import { createClient } from '@supabase/supabase-js';
import { writeFileSync, readFileSync, existsSync } from 'fs';
import { join } from 'path';

const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_ANON_KEY
);

/**
 * Session Manager - Handles auto-login and session persistence
 */
class SessionManager {
  constructor() {
    this.sessionsPath = join(process.cwd(), 'sessions.json');
  }

  /**
   * Save login credentials for auto-login
   */
  async saveCredentials(domain, email, password, userId = null) {
    const sessions = this.loadSessions();
    const key = userId ? `${userId}_${domain}` : domain;
    sessions[key] = { email, password, userId, savedAt: Date.now() };
    writeFileSync(this.sessionsPath, JSON.stringify(sessions, null, 2));
    
    // Also save to database
    if (userId) {
      await supabase.from('saved_sessions').upsert({
        user_id: userId,
        domain,
        email,
        password,
        updated_at: new Date().toISOString()
      }, { onConflict: 'user_id,domain' });
    }
  }

  /**
   * Get saved credentials for domain
   */
  getCredentials(domain, userId = null) {
    const sessions = this.loadSessions();
    const key = userId ? `${userId}_${domain}` : domain;
    return sessions[key] || null;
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
      // Wait for login form
      await page.waitForSelector('input[type="email"], input[type="text"], input[name*="email"], input[id*="email"]', { timeout: 5000 });
      
      // Fill email
      const emailInput = await page.locator('input[type="email"], input[type="text"], input[name*="email"], input[id*="email"]').first();
      await emailInput.fill(email);
      await page.waitForTimeout(500);
      
      // Fill password
      const passwordInput = await page.locator('input[type="password"]').first();
      await passwordInput.fill(password);
      await page.waitForTimeout(500);
      
      // Click login button
      const loginButton = await page.locator('button[type="submit"], button:has-text("Login"), button:has-text("Sign in"), input[type="submit"]').first();
      await loginButton.click();
      
      // Wait for navigation
      await page.waitForLoadState('networkidle', { timeout: 10000 });
      
      // Save session after successful login
      await this.saveBrowserSession(page, domain, credentials.userId);
      
      return true;
    } catch (error) {
      console.error('Auto-login failed:', error.message);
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
   * Clear saved session
   */
  clearSession(domain, userId = null) {
    const sessions = this.loadSessions();
    const key = userId ? `${userId}_${domain}` : domain;
    delete sessions[key];
    writeFileSync(this.sessionsPath, JSON.stringify(sessions, null, 2));
  }
}

export default SessionManager;
