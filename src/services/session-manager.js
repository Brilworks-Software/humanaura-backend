import { createClient } from '@supabase/supabase-js';
import { writeFileSync, readFileSync, existsSync } from 'fs';
import { join } from 'path';

const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_ANON_KEY
);

/**
 * Session Manager - Handles auto-login and session persistence
 * Credentials are stored ONLY in Supabase database (not in local files)
 * Browser sessions (cookies/localStorage) are still stored locally for convenience
 */
class SessionManager {
  constructor() {
    this.sessionsPath = join(process.cwd(), 'sessions.json');
    // Note: sessions.json is now only used for browser sessions (cookies/localStorage), not credentials
  }

  /**
   * Save login credentials for auto-login (only to Supabase database)
   */
  async saveCredentials(domain, email, password, userId = null) {
    // Normalize domain - remove www. and protocol
    const normalizedDomain = domain.replace(/^https?:\/\//, '').replace(/^www\./, '').toLowerCase();
    console.log(`💾 Saving credentials for domain: ${normalizedDomain} (original: ${domain}), userId: ${userId}`);
    
    // Only save to database (Supabase)
    if (userId) {
      try {
        const { data, error } = await supabase.from('saved_sessions').upsert({
          user_id: userId,
          domain: normalizedDomain,
          email,
          password,
          updated_at: new Date().toISOString()
        }, { onConflict: 'user_id,domain' });
        
        if (error) {
          console.error(`   ⚠️ Failed to save to database: ${error.message}`);
          throw new Error(`Failed to save credentials: ${error.message}`);
        } else {
          console.log(`   ✅ Saved to database (Supabase)`);
        }
      } catch (dbError) {
        console.error(`   ⚠️ Database save error: ${dbError.message}`);
        throw new Error(`Failed to save credentials: ${dbError.message}`);
      }
    } else {
      throw new Error('userId is required to save credentials. Credentials are only stored in Supabase database.');
    }
  }

  /**
   * Get saved credentials for domain (only from Supabase database)
   */
  async getCredentials(domain, userId = null) {
    // Normalize domain - remove www. and protocol
    const normalizedDomain = domain.replace(/^https?:\/\//, '').replace(/^www\./, '').toLowerCase();
    console.log(`🔍 Looking for credentials for domain: ${normalizedDomain}, userId: ${userId}`);
    
    // Only check database (Supabase) - no local file fallback
    if (userId) {
      try {
        // Try exact match first
        let { data, error } = await supabase
          .from('saved_sessions')
          .select('domain, email, password')
          .eq('user_id', userId)
          .eq('domain', normalizedDomain)
          .single();
        
        // If not found, try case-insensitive match
        if (error || !data) {
          console.log(`   Exact match not found, trying fuzzy match...`);
          // Fetch all credentials for user to do manual fuzzy matching
          const { data: allCreds, error: allCredsError } = await supabase
            .from('saved_sessions')
            .select('domain, email, password')
            .eq('user_id', userId);
          
          if (allCredsError) {
            console.warn(`   Error fetching all credentials: ${allCredsError.message}`);
          } else if (allCreds && allCreds.length > 0) {
             // 1. Try case-insensitive specific match
             let match = allCreds.find(cred => cred.domain.toLowerCase() === normalizedDomain);
             
             // 2. If no match, try finding base domain match (e.g. app.example.com -> example.com)
             if (!match) {
               match = allCreds.find(cred => {
                 const storedDomain = cred.domain.toLowerCase();
                 return normalizedDomain.endsWith(storedDomain) || storedDomain.endsWith(normalizedDomain);
               });
             }

            if (match) {
              console.log(`   ✅ Found matching credential (fuzzy match: ${match.domain})`);
              data = match;
              error = null;
            } else {
              console.log(`   ❌ No matching credential found. Available domains: ${allCreds.map(c => c.domain).join(', ')}`);
            }
          } else {
            console.log(`   No credentials saved for this user`);
          }
        }
        
        if (!error && data) {
          console.log(`   ✅ Found credentials for ${normalizedDomain} (email: ${data.email})`);
          return {
            email: data.email,
            password: data.password,
            userId: userId
          };
        } else {
          console.log(`   ❌ No credentials found in database for ${normalizedDomain}`);
          return null;
        }
      } catch (error) {
        console.warn('   ⚠️ Failed to get credentials from database:', error.message);
        return null;
      }
    } else {
      console.log(`   ⚠️ No userId provided. Credentials are only stored in Supabase database.`);
      return null;
    }
  }

  /**
   * Save browser cookies/storage for session persistence
   */
  async saveBrowserSession(page, domain, userId = null) {
    const cookies = await page.context().cookies();
    const localStorage = await page.evaluate(() => JSON.stringify(localStorage));
    const sessionStorage = await page.evaluate(() => JSON.stringify(sessionStorage));
    
    const sessions = this.loadSessions();
    const key = userId ? `${userId}_${domain}` : domain;
    sessions[key] = {
      ...sessions[key],
      cookies,
      localStorage,
      sessionStorage,
      savedAt: Date.now()
    };
    
    writeFileSync(this.sessionsPath, JSON.stringify(sessions, null, 2));
  }

  /**
   * Restore browser session
   */
  async restoreBrowserSession(page, domain, userId = null) {
    const sessions = this.loadSessions();
    const key = userId ? `${userId}_${domain}` : domain;
    const session = sessions[key];
    
    if (!session) return false;

    try {
      // Restore cookies
      if (session.cookies) {
        await page.context().addCookies(session.cookies);
      }

      // Restore localStorage
      if (session.localStorage) {
        await page.evaluate((data) => {
          const items = JSON.parse(data);
          for (const key in items) {
            localStorage.setItem(key, items[key]);
          }
        }, session.localStorage);
      }

      // Restore sessionStorage
      if (session.sessionStorage) {
        await page.evaluate((data) => {
          const items = JSON.parse(data);
          for (const key in items) {
            sessionStorage.setItem(key, items[key]);
          }
        }, session.sessionStorage);
      }

      return true;
    } catch (error) {
      console.error('Failed to restore session:', error.message);
      return false;
    }
  }

  /**
   * Auto-login to website
   */
  async autoLogin(page, domain, credentials) {
    const { email, password } = credentials;
    
    try {
      console.log(`🔐 Attempting auto-login for ${domain} with email: ${email}`);
      
      // Wait for page to be fully ready
      await page.waitForLoadState('domcontentloaded');
      await page.waitForTimeout(2000); // Give more time for dynamic content
      
      // Check if we're already logged in
      const currentUrl = page.url();
      const pageText = await page.textContent('body').catch(() => '');
      if (!currentUrl.toLowerCase().includes('login') && 
          !currentUrl.toLowerCase().includes('signin') &&
          !pageText.toLowerCase().includes('sign in') &&
          !pageText.toLowerCase().includes('log in')) {
        console.log('✅ Already logged in or not on login page');
        return true;
      }
      
      // Wait for form to be visible and interactive
      await page.waitForTimeout(1000);
      
      // Try multiple selectors for email/username field - more comprehensive
      const emailSelectors = [
        'input[type="email"]',
        'input[type="text"][name*="email" i]',
        'input[type="text"][id*="email" i]',
        'input[type="text"][placeholder*="email" i]',
        'input[name*="email" i]',
        'input[id*="email" i]',
        'input[name*="user" i]',
        'input[id*="user" i]',
        'input[name*="login" i]',
        'input[id*="login" i]',
        'input[autocomplete="username"]',
        'input[autocomplete="email"]',
        // Try to find first text input that's not password
        'form input[type="text"]:first-of-type',
        'input[type="text"]:not([type="password"]):first-of-type',
        // New selectors
        'input[id*="username" i]',
        'input[name*="username" i]',
        'input[placeholder*="username" i]',
        'input[aria-label*="email" i]',
        'input[aria-label*="username" i]'
      ];
      
      let emailInput = null;
      let emailSelector = null;
      
      for (const selector of emailSelectors) {
        try {
          // Wait for selector with longer timeout
          await page.waitForSelector(selector, { timeout: 3000, state: 'visible' });
          const input = page.locator(selector).first();
          
          // Check if it's actually visible and enabled
          const isVisible = await input.isVisible().catch(() => false);
          const isEnabled = await input.isEnabled().catch(() => false);
          
          if (isVisible && isEnabled) {
            emailInput = input;
            emailSelector = selector;
            console.log(`✅ Found email input with selector: ${selector}`);
            break;
          }
        } catch (e) {
          continue;
        }
      }
      
      if (!emailInput) {
        console.error('❌ Could not find email/username input field');
        // Try to get page HTML for debugging
        const html = await page.content().catch(() => '');
        console.log('Page HTML snippet (first 1000 chars):', html.substring(0, 1000));
        throw new Error('Could not find email/username input field');
      }
      
      // Clear any existing value and fill email
      try {
        await emailInput.click({ timeout: 5000 });
        await emailInput.clear({ timeout: 2000 });
        await emailInput.fill(email, { timeout: 5000 });
        // Trigger events to simulate user input
        await emailInput.dispatchEvent('input');
        await emailInput.dispatchEvent('change');
        await page.waitForTimeout(500);
        console.log('✅ Email filled');
      } catch (fillError) {
        console.error('Error filling email:', fillError.message);
        throw new Error(`Failed to fill email: ${fillError.message}`);
      }
      
      // Find password field - wait longer and check multiple ways
      // Find password field
      let passwordInput = null;
      try {
        // QUICK CHECK: Is password field already visible?
        const isPasswordVisible = await page.isVisible('input[type="password"]');
        
        if (!isPasswordVisible) {
          console.log('ℹ️ Password field not visible yet. Checking for multi-step login...');
          
          // Look for "Next" / "Continue" buttons
          const nextButtonSelectors = [
            'button:has-text("Next")',
            'button:has-text("Continue")',
            'button:has-text("Sign in")', // sometimes confusingly used for next
            '[role="button"]:has-text("Next")',
            'button[type="submit"]' // Generic submit often moves to next step
          ];
          
          for (const selector of nextButtonSelectors) {
             const btn = page.locator(selector).first();
             if (await btn.isVisible()) {
               console.log(`👉 Clicking potential 'Next' button: ${selector}`);
               await btn.click();
               await page.waitForTimeout(2000); // Wait for transition
               break;
             }
          }
        }

        // Now look for password field definitely
        await page.waitForSelector('input[type="password"]', { timeout: 5000, state: 'visible' });
        passwordInput = page.locator('input[type="password"]').first();
        
        const isVisible = await passwordInput.isVisible({ timeout: 2000 }).catch(() => false);
        const isEnabled = await passwordInput.isEnabled({ timeout: 2000 }).catch(() => false);
        
        if (!isVisible || !isEnabled) {
          throw new Error('Password field not visible or enabled');
        }
      } catch (e) {
        console.error('❌ Could not find password input field:', e.message);
        throw new Error('Could not find password input field - multi-step login may have failed');
      }
      
      // Fill password
      try {
        await passwordInput.click({ timeout: 5000 });
        await passwordInput.clear({ timeout: 2000 });
        await passwordInput.fill(password, { timeout: 5000 });
        // Trigger events
        await passwordInput.dispatchEvent('input');
        await passwordInput.dispatchEvent('change');
        await page.waitForTimeout(500);
        console.log('✅ Password filled');
      } catch (fillError) {
        console.error('Error filling password:', fillError.message);
        throw new Error(`Failed to fill password: ${fillError.message}`);
      }
      
      // Try multiple selectors for login button - expanded list
      const loginButtonSelectors = [
        'button[type="submit"]',
        'input[type="submit"]',
        'button:has-text("Login")',
        'button:has-text("Sign in")',
        'button:has-text("Log in")',
        'button:has-text("Sign In")',
        'button:has-text("Log In")',
        'button:has-text("login")',
        'button:has-text("sign in")',
        '[role="button"]:has-text("Login")',
        '[role="button"]:has-text("Sign in")',
        'form button[type="submit"]',
        'form input[type="submit"]',
        'button.submit',
        'input.submit',
        'button.login',
        'button.signin',
        // Try finding submit button in the same form as the inputs
        `${emailSelector} ~ button[type="submit"]`,
        `input[type="password"] ~ button[type="submit"]`,
        'form button:not([type="button"])',
        'form input:not([type="text"]):not([type="password"]):not([type="hidden"])',
        // New selectors
        'button[data-testid*="login" i]',
        'button[data-testid*="signin" i]',
        'button[id*="login" i]',
        'button[id*="signin" i]'
      ];
      
      let loginButton = null;
      for (const selector of loginButtonSelectors) {
        try {
          const button = page.locator(selector).first();
          const isVisible = await button.isVisible({ timeout: 2000 }).catch(() => false);
          const isEnabled = await button.isEnabled({ timeout: 2000 }).catch(() => false);
          
          if (isVisible && isEnabled) {
            loginButton = button;
            console.log(`✅ Found login button with selector: ${selector}`);
            break;
          }
        } catch (e) {
          continue;
        }
      }
      
      if (!loginButton) {
        // Try pressing Enter as fallback
        console.log('⚠️ Login button not found, trying Enter key on password field');
        await passwordInput.press('Enter');
        await page.waitForTimeout(1000);
      } else {
        try {
          await loginButton.click({ timeout: 5000 });
          console.log('✅ Login button clicked');
          await page.waitForTimeout(1000);
        } catch (clickError) {
          console.warn('Click failed, trying Enter key:', clickError.message);
          await passwordInput.press('Enter');
          await page.waitForTimeout(1000);
        }
      }
      
      // Wait for navigation or form submission - give more time
      await page.waitForTimeout(3000);
      
      // Wait for either navigation or check if we're still on login page
      try {
        await page.waitForLoadState('networkidle', { timeout: 15000 });
      } catch (e) {
        // If networkidle times out, that's okay - check URL instead
        console.log('Network idle timeout, checking URL...');
      }
      
      // Check if login was successful
      const newUrl = page.url();
      const newPageText = await page.textContent('body').catch(() => '');
      const pageTitle = await page.title().catch(() => '');
      
      // Check for success indicators
      const isStillOnLoginPage = 
        newUrl.toLowerCase().includes('login') || 
        newUrl.toLowerCase().includes('signin') ||
        newPageText.toLowerCase().includes('invalid') ||
        newPageText.toLowerCase().includes('incorrect') ||
        newPageText.toLowerCase().includes('wrong password') ||
        newPageText.toLowerCase().includes('authentication failed') ||
        pageTitle.toLowerCase().includes('login') ||
        pageTitle.toLowerCase().includes('sign in');
      
      if (!isStillOnLoginPage) {
        console.log('✅ Auto-login appears successful - URL changed or no login indicators found');
        console.log(`   New URL: ${newUrl}`);
        // Save session after successful login
        try {
          await this.saveBrowserSession(page, domain, credentials.userId);
        } catch (sessionError) {
          console.warn('Failed to save browser session:', sessionError.message);
        }
        return true;
      }
      
      console.warn('⚠️ Auto-login may have failed - still on login page or error detected');
      console.log(`   Current URL: ${newUrl}`);
      console.log(`   Page title: ${pageTitle}`);
      return false;
    } catch (error) {
      console.error('❌ Auto-login failed:', error.message);
      console.error('   Stack:', error.stack);
      return false;
    }
  }

  /**
   * Load sessions from file
   */
  loadSessions() {
    if (!existsSync(this.sessionsPath)) {
      return {};
    }
    try {
      return JSON.parse(readFileSync(this.sessionsPath, 'utf-8'));
    } catch {
      return {};
    }
  }

  /**
   * Clear saved session (only from Supabase database)
   */
  async clearSession(domain, userId = null) {
    if (!userId) {
      console.warn('⚠️ userId is required to clear session. Sessions are only stored in Supabase database.');
      return;
    }
    
    const normalizedDomain = domain.replace(/^https?:\/\//, '').replace(/^www\./, '').toLowerCase();
    
    try {
      const { error } = await supabase
        .from('saved_sessions')
        .delete()
        .eq('user_id', userId)
        .eq('domain', normalizedDomain);
      
      if (error) {
        console.error(`⚠️ Failed to delete session from database: ${error.message}`);
      } else {
        console.log(`✅ Deleted session for ${normalizedDomain} from database`);
      }
    } catch (error) {
      console.error(`⚠️ Error clearing session: ${error.message}`);
    }
  }
}

export default SessionManager;
