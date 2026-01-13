import { chromium } from 'playwright';
import { existsSync } from 'fs';

/**
 * Browser Controller using Playwright
 * Handles all browser interactions with bundled Chromium
 */
class BrowserController {
  constructor(options = {}) {
    this.userId = options.userId || null;
    this.headless = options.headless !== undefined ? options.headless : false;
    this.debug = options.debug || false;
    this.userDataDir = options.userDataDir || '/home/brilworks/.config/google-chrome/Profile 3'; // Chrome profile path - CASE SENSITIVE!
    this.playwright = null;
    this.browser = null;
    this.context = null;
    this.page = null;
  }

  /**
   * Initialize Chromium browser with Playwright
   */
  async start() {
    // Force headless if no DISPLAY environment variable (production server)
    if (!process.env.DISPLAY) {
      if (!this.headless && this.debug) {
        console.log('⚠️  No DISPLAY detected, forcing headless mode');
      }
      this.headless = true;
    }

    if (this.debug) {
      console.log(`🚀 Starting Chromium browser (headless=${this.headless})`);
    }

    // Launch browser with anti-detection settings
    // Note: --no-sandbox is only needed for bundled Chromium, not system Chrome
    const baseArgsForChrome = [
      // '--no-sandbox', // Not supported when using channel: 'chrome' (system Chrome)
      '--disable-dev-shm-usage',
      '--disable-blink-features=AutomationControlled'
    ];
    
    const baseArgsForChromium = [
      '--no-sandbox', // Needed for bundled Chromium in restricted environments
      '--disable-dev-shm-usage',
      '--disable-blink-features=AutomationControlled'
    ];

    // Use persistent context for Chrome profiles, regular launch otherwise
    if (this.userDataDir) {
      console.log('📂 Chrome Profile Configuration:');
      console.log(`   - Profile Path: ${this.userDataDir}`);
      
      // Check if profile exists
      if (!existsSync(this.userDataDir)) {
        console.warn(`⚠️  Profile path does not exist: ${this.userDataDir}`);
        console.log('   Falling back to default Chromium...');
        this.userDataDir = null;
      } else {
        console.log(`   ✓ Profile found`);
      }
      
      if (this.userDataDir) {
        console.log(`   - Using launchPersistentContext with existing profile`);
        console.log(`   - This will restore your bookmarks, history, extensions, and settings`);
        
        const contextOptions = {
          headless: this.headless,
          channel: 'chrome',
          args: baseArgsForChrome,
          viewport: { width: 1920, height: 1080 },
          userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36'
        };
        
        console.log('🔧 Launch Options:', JSON.stringify(contextOptions, null, 2));
        
        try {
          console.log(`⏳ Loading Chrome profile from: ${this.userDataDir}`);
          console.log('   Note: This will use the actual Chrome profile with all your data');
          
          // Important: Use the profile directory with launchPersistentContext
          // This creates a new context that uses the Chrome profile data
          this.context = await chromium.launchPersistentContext(this.userDataDir, contextOptions);
          this.browser = this.context.browser();
          
          console.log('✅ Browser launched successfully with your Chrome profile');
          console.log('   ✓ Your bookmarks, history, and extensions are available');
          console.log('   ✓ Cookies and site data are loaded');
          
        } catch (error) {
          console.error('❌ Failed to load profile:', error.message);
          if (error.message.includes('Timeout')) {
            console.error('   Chrome took too long to start - profile may be locked');
            console.error('   Make sure NO Chrome windows are running');
          } else {
            console.error('   Possible causes:');
            console.error('   - Chrome is running with this profile (close all Chrome windows)');
            console.error('   - Profile is corrupted');
            console.error('   - Insufficient permissions');
          }
          console.error('\n   Falling back to default Chromium...');
          this.userDataDir = null;
        }
      }
    }
    
    // Fallback: Use regular Chromium launch if profile failed or not specified
    if (!this.userDataDir) {
      console.log('📦 Using default Chromium (no profile specified)');
      
      const launchOptions = {
        headless: this.headless,
        args: baseArgsForChromium // Use args with --no-sandbox for bundled Chromium
      };
      
      console.log('🔧 Launch Options:', JSON.stringify(launchOptions, null, 2));
      
      try {
        console.log('⏳ Launching browser...');
        this.browser = await chromium.launch(launchOptions);
        console.log('✅ Browser launched successfully');
      } catch (error) {
        console.error('❌ Browser launch failed:', error.message);
        console.error('   Error details:', error);
        throw error;
      }

      // Create context with anti-detection settings
      this.context = await this.browser.newContext({
        viewport: { width: 1920, height: 1080 },
        userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36'
      });
    }

    // Get or create page
    const pages = this.context.pages();
    this.page = pages.length > 0 ? pages[0] : await this.context.newPage();

    // Remove webdriver property
    await this.page.addInitScript(() => {
      Object.defineProperty(navigator, 'webdriver', {
        get: () => undefined
      });
    });

    // Set default timeout
    this.page.setDefaultTimeout(30000);

    if (this.debug) {
      console.log('✅ Browser started successfully');
    }
  }

  /**
   * Navigate to URL
   */
  async goto(url) {
    if (!url.startsWith('http')) {
      url = `https://${url}`;
    }

    if (this.debug) {
      console.log(`🌐 Navigating to: ${url}`);
    }

    try {
      await this.page.goto(url, { waitUntil: 'domcontentloaded' });
      await this.page.waitForTimeout(1000);
      return {
        url: this.page.url(),
        title: await this.page.title()
      };
    } catch (error) {
      return { success: false, error: error.message, url };
    }
  }

  /**
   * Click element by CSS selector or text content
   */
  async click(selector, timeout = 10000) {
    if (this.debug) {
      console.log(`🖱️  Clicking: ${selector}`);
    }

    try {
      // Normalize :contains('text') into text-based flow
      let normalizedSelector = selector;
      let containsText = null;
      const containsMatch = selector.match(/^(.*):contains\(['"]([^'"]+)['"]\)$/);
      if (containsMatch) {
        normalizedSelector = containsMatch[1].trim();
        containsText = containsMatch[2];
        if (this.debug) {
          console.log(`   🔄 Converting :contains() → hasText flow`);
          console.log(`   📝 Base selector: ${normalizedSelector || 'any element'}`);
          console.log(`   📝 Text to find: "${containsText}"`);
        }
      }

      // Check if selector contains invalid [text=] attribute
      const hasTextAttribute = /\[text=['"][^'"]*['"]\]/.test(normalizedSelector);
      
      if (hasTextAttribute) {
        // Extract text and base selector
        const textMatch = normalizedSelector.match(/\[text=['"]([^'"]*)['"]\]/);
        const textToFind = textMatch ? textMatch[1] : null;
        const baseSelector = normalizedSelector.replace(/\[text=['"][^'"]*['"]\]/, '').trim();
        
        if (this.debug) {
          console.log(`   🔍 Detected text-based selector`);
          console.log(`   📝 Base selector: ${baseSelector || 'any element'}`);
          console.log(`   📝 Text to find: "${textToFind}"`);
        }
        
        // Use Playwright's text locator
        if (baseSelector) {
          // Find element by base selector that contains the text
          const element = this.page.locator(baseSelector).filter({ hasText: textToFind }).first();
          await element.waitFor({ timeout, state: 'visible' });
          await element.scrollIntoViewIfNeeded();
          await this.page.waitForTimeout(300);
          await element.click();
        } else {
          // Find any element with that text
          const element = this.page.getByText(textToFind, { exact: false }).first();
          await element.waitFor({ timeout, state: 'visible' });
          await element.scrollIntoViewIfNeeded();
          await this.page.waitForTimeout(300);
          await element.click();
        }
        
        await this.page.waitForTimeout(500);
        
        if (this.debug) {
          console.log(`   ✅ Successfully clicked element with text: "${textToFind}"`);
        }
        
        return { success: true, selector, method: 'text-based' };
      }
      
      // Handle :contains converted flow
      if (containsText !== null) {
        const base = normalizedSelector || '*';
        const element = this.page.locator(base).filter({ hasText: containsText }).first();
        await element.waitFor({ timeout, state: 'visible' });
        await element.scrollIntoViewIfNeeded();
        await this.page.waitForTimeout(300);
        await element.click();
        await this.page.waitForTimeout(500);
        return { success: true, selector, method: 'contains-text' };
      }

      // Amazon search results: pick the first visible result link when present
      if (normalizedSelector.includes("div[data-component-type='s-search-result']")) {
        try {
          await this.page.waitForLoadState('domcontentloaded', { timeout });
          await this.page.waitForLoadState('networkidle', { timeout }).catch(() => {});

          const results = this.page.locator("div[data-component-type='s-search-result']");
          const firstResult = results.first();
          await firstResult.waitFor({ timeout, state: 'visible' });

          // Prefer product title link under h2; fallback to any anchor within the result card
          const firstLink = firstResult.locator('h2 a, a').first();
          await firstLink.scrollIntoViewIfNeeded();
          await this.page.waitForTimeout(200);
          await firstLink.click();
          await this.page.waitForTimeout(500);
          return { success: true, selector, method: 'amazon-first-result' };
        } catch (amazonErr) {
          if (this.debug) {
            console.log(`   ⚠️  Amazon result fallback failed: ${amazonErr.message}`);
          }
          // continue to generic flow below
        }
      }

      // Regular CSS selector
      await this.page.waitForSelector(normalizedSelector, { timeout });
      await this.page.locator(normalizedSelector).scrollIntoViewIfNeeded();
      await this.page.waitForTimeout(300);
      await this.page.click(normalizedSelector);
      await this.page.waitForTimeout(500);
      return { success: true, selector, method: 'css' };
      
    } catch (error) {
      if (this.debug) {
        console.error(`   ❌ Click failed: ${error.message}`);
        
        // Add diagnostics
        try {
          const hasTextAttribute = /\[text=['"][^'"]*['"]\]/.test(normalizedSelector);
          if (hasTextAttribute) {
            const textMatch = normalizedSelector.match(/\[text=['"]([^'"]*)['"]\]/);
            const text = textMatch ? textMatch[1] : '';
            console.log(`   🔍 Diagnosing text-based selector failure...`);
            console.log(`   📝 Looking for text: "${text}"`);
            
            // Check if any elements exist with that text
            const count = await this.page.getByText(text, { exact: false }).count();
            console.log(`   📊 Found ${count} element(s) containing "${text}"`);
            
            if (count > 0) {
              console.log(`   ⚠️  Element exists but may not be clickable or visible`);
            } else {
              console.log(`   ⚠️  No elements found with that text on the page`);
            }
          } else {
            // Regular selector diagnostics
            const count = await this.page.locator(normalizedSelector).count();
            console.log(`   📊 Found ${count} element(s) matching selector`);
            
            if (count > 0) {
              const visible = await this.page.locator(normalizedSelector).first().isVisible().catch(() => false);
              console.log(`   👁️  First match visible: ${visible}`);
            }
          }
        } catch (diagError) {
          // Ignore diagnostic errors
        }

        // Fallback for strict mode: click first match if multiple
        if (/strict mode violation/i.test(error.message)) {
          try {
            const first = this.page.locator(normalizedSelector).first();
            await first.waitFor({ timeout: 5000, state: 'visible' });
            await first.scrollIntoViewIfNeeded();
            await this.page.waitForTimeout(200);
            await first.click();
            await this.page.waitForTimeout(400);
            return { success: true, selector, method: 'css-first-fallback' };
          } catch (fallbackErr) {
            if (this.debug) {
              console.error(`   ❌ Fallback click failed: ${fallbackErr.message}`);
            }
          }
        }
      }
      return { success: false, error: error.message, selector };
    }
  }

  /**
   * Fill input field
   */
  async fill(selector, value, timeout = 10000) {
    if (this.debug) {
      console.log(`⌨️  Filling ${selector} with: ${value.substring(0, 50)}...`);
    }

    try {
      const locator = this.page.locator(selector);
      await locator.waitFor({ timeout, state: 'visible' });
      await locator.scrollIntoViewIfNeeded();
      await this.page.waitForTimeout(150);

      // If already has desired value, skip
      let currentValue = '';
      try {
        currentValue = await locator.inputValue();
      } catch (e) {
        // ignore
      }
      if (currentValue === value) {
        if (this.debug) {
          console.log('   ✅ Field already has desired value, skipping');
        }
        return { success: true, selector, value_set: currentValue, skipped: true };
      }

      // Focus the field
      await locator.click({ timeout: 2000 }).catch(() => {});
      await this.page.waitForTimeout(80);

      // Clear via Ctrl/Command+A then Backspace
      await locator.press('Control+A').catch(() => {});
      await locator.press('Backspace').catch(() => {});
      await this.page.waitForTimeout(80);

      // Primary fill
      await locator.fill(value);
      await this.page.waitForTimeout(180);

      // Verify
      let actualValue = '';
      try {
        actualValue = await locator.inputValue();
      } catch (e) {
        // ignore
      }

      // Fallback to typing if mismatch
      if (actualValue !== value) {
        if (this.debug) {
          console.log(`   ⚠️  Fill mismatch. Retrying with typing fallback (got '${actualValue}')`);
        }
        await locator.click({ timeout: 2000 }).catch(() => {});
        await locator.press('Control+A').catch(() => {});
        await locator.press('Backspace').catch(() => {});
        await this.page.waitForTimeout(80);
        await locator.type(value, { delay: 20 });
        await this.page.waitForTimeout(200);
        try {
          actualValue = await locator.inputValue();
        } catch (e) {
          // ignore
        }
      }

      const success = actualValue === value;
      if (!success && this.debug) {
        console.log(`   ⚠️  Warning: Expected '${value}' but got '${actualValue}'`);
      }

      return { success, selector, value_set: actualValue };
    } catch (error) {
      if (this.debug) {
        console.error(`   ❌ Fill failed: ${error.message}`);
        try {
          const count = await this.page.locator(selector).count();
          console.log(`   📊 Found ${count} element(s) for selector`);
        } catch (_) {}
      }
      return { success: false, error: error.message, selector };
    }
  }

  /**
   * Get text content
   */
  async getText(selector = null) {
    try {
      if (selector) {
        return await this.page.locator(selector).textContent();
      } else {
        return await this.page.locator('body').textContent();
      }
    } catch (error) {
      return `Error: ${error.message}`;
    }
  }

  /**
   * Take screenshot
   */
  async screenshot(filename = null) {
    try {
      if (filename) {
        await this.page.screenshot({ path: filename });
        return { success: true, filename };
      } else {
        const screenshotBuffer = await this.page.screenshot();
        const screenshot_base64 = screenshotBuffer.toString('base64');
        return { success: true, base64: screenshot_base64 };
      }
    } catch (error) {
      return { success: false, error: error.message };
    }
  }

  /**
   * Execute JavaScript
   */
  async executeScript(script) {
    return await this.page.evaluate(script);
  }

  /**
   * Get current URL
   */
  getCurrentUrl() {
    return this.page.url();
  }

  /**
   * Get page HTML source
   */
  async getPageSource() {
    return await this.page.content();
  }

  /**
   * Get simplified DOM structure
   */
  async getDomStructure() {
    try {
      const domScript = () => {
        const elements = document.querySelectorAll('a, button, input, textarea, select');
        return Array.from(elements).slice(0, 50).map(el => ({
          tag: el.tagName.toLowerCase(),
          type: el.type || '',
          id: el.id || '',
          class: el.className || '',
          text: el.textContent?.trim().substring(0, 50) || '',
          placeholder: el.placeholder || '',
          name: el.name || '',
          visible: el.offsetParent !== null
        }));
      };
      return await this.page.evaluate(domScript);
    } catch (error) {
      return [];
    }
  }

  /**
   * Find elements
   */
  async findElements(selector) {
    try {
      const elements = await this.page.locator(selector).all();
      const results = [];
      
      for (const el of elements.slice(0, 20)) {
        const tag = await el.evaluate(e => e.tagName.toLowerCase());
        const text = (await el.textContent() || '').substring(0, 100);
        const visible = await el.isVisible();
        results.push({ tag, text, visible });
      }
      
      return results;
    } catch (error) {
      return [];
    }
  }

  /**
   * Find clickable element by text content (smart fallback)
   */
  async clickByText(text, elementType = 'button, a, [role="button"]') {
    if (this.debug) {
      console.log(`🔍 Finding clickable element with text: "${text}"`);
    }
    
    try {
      // Try exact match first
      let element = this.page.locator(elementType).filter({ hasText: new RegExp(`^${text}$`, 'i') }).first();
      
      if (await element.count() === 0) {
        // Try partial match
        element = this.page.locator(elementType).filter({ hasText: text }).first();
      }
      
      if (await element.count() === 0) {
        throw new Error(`No clickable element found with text: "${text}"`);
      }
      
      await element.waitFor({ timeout: 10000, state: 'visible' });
      await element.scrollIntoViewIfNeeded();
      await this.page.waitForTimeout(300);
      await element.click();
      await this.page.waitForTimeout(500);
      
      if (this.debug) {
        console.log(`   ✅ Successfully clicked: "${text}"`);
      }
      
      return { success: true, text, method: 'text-search' };
      
    } catch (error) {
      if (this.debug) {
        console.error(`   ❌ Click by text failed: ${error.message}`);
      }
      return { success: false, error: error.message, text };
    }
  }

  /**
   * Wait for element
   */
  async waitForElement(selector, timeout = 10000) {
    try {
      await this.page.waitForSelector(selector, { timeout });
      return { success: true, found: true };
    } catch (error) {
      return { success: false, found: false, error: 'Timeout' };
    }
  }

  /**
   * Close browser
   */
  async close() {
    if (this.debug) {
      console.log('🔴 Closing browser');
    }

    try {
      if (this.page) {
        await this.page.close();
      }
      if (this.context) {
        await this.context.close();
      }
      if (this.browser) {
        await this.browser.close();
      }
    } catch (error) {
      if (this.debug) {
        console.log(`⚠️  Error closing browser: ${error.message}`);
      }
    }
  }
}

export default BrowserController;
