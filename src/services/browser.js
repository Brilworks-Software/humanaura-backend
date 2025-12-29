import { chromium } from 'playwright';
import { createWorker } from 'tesseract.js';
import { unlinkSync } from 'fs';
import { join } from 'path';
import DOMInspector from '../utils/dom-inspector.js';
import WebScraper from './scraper.js';
import SelectorHelper from '../utils/selector-helper.js';
import VisionAgent from '../agents/vision-agent.js';
import VisionProvider from '../providers/vision-provider.js';
import VirtualMouse from '../utils/virtual-mouse.js';
import VisionAutomation from '../utils/vision-automation.js';
import VisualScanner from '../utils/visual-scanner.js';
import SessionManager from './session-manager.js';

/**
 * Browser controller using Playwright
 * Manages Chrome browser instance and page interactions
 */
class BrowserController {
  constructor(userId = null) {
    this.browser = null;
    this.page = null; // Primary page
    this.pages = new Map(); // Multiple pages/tabs: Map<tabId, page>
    this.activeTabId = 'main'; // Current active tab
    this.context = null;
    this.ocrWorker = null;
    this.ocrInitialized = false;
    this.domInspector = null;
    this.scraper = null;
    this.selectorHelper = null;
    this.visionAgent = null;
    this.visionProvider = null;
    this.visionMode = false;
    this.visionAutomation = null;
    this.visualScanner = null;
    this.sessionManager = new SessionManager();
    this.userId = userId; // Store userId for credential lookup
  }

  /**
   * Initializes Tesseract OCR worker
   * Used as fallback when page design disappears
   */
  async initializeOCR() {
    if (this.ocrInitialized) return;
    
    try {
      console.log('📸 Initializing OCR (Tesseract.js)...');
      this.ocrWorker = await createWorker('eng');
      this.ocrInitialized = true;
      console.log('✓ OCR initialized');
    } catch (error) {
      console.warn('⚠️  OCR initialization failed:', error.message);
      this.ocrWorker = null;
    }
  }

  /**
   * Extracts text from screenshot using OCR
   * Fallback when page design disappears or DOM extraction fails
   * @param {string} screenshotPath - Path to screenshot
   * @returns {Promise<string>} Extracted text with structure
   */
  async extractTextFromScreenshot(screenshotPath) {
    if (!this.ocrWorker) {
      await this.initializeOCR();
      if (!this.ocrWorker) {
        return 'OCR not available';
      }
    }

    try {
      // Use OCR with better settings for structured text
      const { data } = await this.ocrWorker.recognize(screenshotPath, {
        tessedit_pageseg_mode: '6', // Assume uniform block of text
      });
      
      // Format the text better
      let text = data.text.trim();
      
      // Try to extract structured information from OCR
      const lines = text.split('\n').filter(line => line.trim().length > 0);
      const structured = {
        allText: text.substring(0, 5000),
        lines: lines.slice(0, 50), // First 50 lines
        buttons: lines.filter(line => 
          /^(search|find|book|select|click|go|submit|continue|next|confirm)/i.test(line.trim())
        ),
        inputs: lines.filter(line => 
          /(where|from|to|date|departure|destination|origin)/i.test(line.trim())
        ),
      };
      
      let result = `OCR EXTRACTED TEXT:\n${structured.allText}\n\n`;
      if (structured.buttons.length > 0) {
        result += `POSSIBLE BUTTONS/ACTIONS:\n${structured.buttons.map(b => `- ${b}`).join('\n')}\n\n`;
      }
      if (structured.inputs.length > 0) {
        result += `POSSIBLE INPUT FIELDS:\n${structured.inputs.map(i => `- ${i}`).join('\n')}\n`;
      }
      
      return result;
    } catch (error) {
      console.error('OCR extraction error:', error.message);
      return '';
    }
  }

  /**
   * Checks if page design/CSS is still intact
   * More lenient check - only flags as broken if clearly broken
   * @returns {Promise<boolean>} True if design is intact
   */
  async isDesignIntact() {
    if (!this.page) return false;
    
    try {
      const designStatus = await this.page.evaluate(() => {
        // Check multiple indicators
        const checks = {
          hasBody: !!document.body,
          hasContent: document.body && document.body.children.length > 0,
          hasStylesheets: document.styleSheets.length > 0,
          hasComputedStyles: false,
          elementsVisible: false,
        };

        if (document.body) {
          const computedStyle = window.getComputedStyle(document.body);
          // Check if body has any non-default styling
          checks.hasComputedStyles = computedStyle.display !== 'initial' && 
                                     computedStyle.display !== '';
          
          // Check if at least some elements are visible (not all hidden)
          const visibleElements = document.querySelectorAll('input, button, div, span');
          checks.elementsVisible = visibleElements.length > 0;
          
          // Check if elements have reasonable dimensions (not all 0x0)
          let hasSizedElements = false;
          for (let i = 0; i < Math.min(10, visibleElements.length); i++) {
            const rect = visibleElements[i].getBoundingClientRect();
            if (rect.width > 0 && rect.height > 0) {
              hasSizedElements = true;
              break;
            }
          }
          checks.hasSizedElements = hasSizedElements;
        }

        // Design is intact if we have basic structure and some visible elements
        // Be lenient - only flag as broken if clearly broken
        return checks.hasBody && 
               checks.hasContent && 
               (checks.hasStylesheets || checks.hasComputedStyles) &&
               checks.elementsVisible &&
               checks.hasSizedElements;
      });
      
      return designStatus;
    } catch (error) {
      // If check fails, assume design is intact (don't block on errors)
      return true;
    }
  }

  /**
   * Launches a new Chrome browser instance
   * Uses Playwright's managed Chromium for both production and development
   */
  async launch(reuseExisting = true) {
    // Check if context is already running and reuse it
    if (reuseExisting && this.context) {
      try {
        // Check if context is still valid by trying to get pages
        const pages = this.context.pages();
        if (pages && pages.length >= 0) {
          console.log('✓ Reusing existing browser context');
          // Create a new tab instead of launching new browser
          const newPage = await this.context.newPage();
          const newTabId = `tab-${Date.now()}`;
          this.pages.set(newTabId, newPage);
          this.activeTabId = newTabId;
          this.page = newPage;
          
          // Get browser instance if not already set
          if (!this.browser) {
            this.browser = this.context.browser();
          }
          
          // Reinitialize components for new page
          this.virtualMouse = new VirtualMouse(this.page);
          await this.virtualMouse.enable();
          this.domInspector = new DOMInspector(this.page);
          this.scraper = new WebScraper(this.page);
          this.selectorHelper = new SelectorHelper(this.page);
          
          await this.page.waitForLoadState('domcontentloaded');
          await this.page.bringToFront();
          
          console.log(`✓ Opened new tab in existing browser (tab: ${newTabId})`);
          return;
        }
      } catch (e) {
        // Context is closed or invalid, will launch new one
        console.log('Existing context invalid, launching new browser');
        this.context = null;
        this.browser = null;
      }
    }
    
    // Use Playwright's managed Chromium (works in both production and development)
    // In production, must use headless mode (no display available)
    // Screenshots still work in headless mode
    const headless = process.env.HEADLESS === 'true' || process.env.NODE_ENV === 'production';
    
    console.log(`🚀 Launching browser with Playwright managed Chromium (${headless ? 'headless' : 'headed'} mode)...`);
    
    const launchOptions = {
      headless: headless,
      slowMo: headless ? 0 : 100,
      args: [
        '--start-maximized',
        '--disable-blink-features=AutomationControlled',
        '--disable-dev-shm-usage',
        '--no-sandbox', // Required for production environments like Render
        '--disable-setuid-sandbox', // Additional sandbox flag for production
        '--disable-web-security',
        '--disable-features=IsolateOrigins,site-per-process',
        '--disable-site-isolation-trials',
        '--disable-features=ImprovedCookieControls,LazyFrameLoading,GlobalMediaControls,DestroyProfileOnBrowserClose,MediaRouter,DialMediaRouteProvider,AcceptCHFrame,AutoExpandDetailsElement,CertificateTransparencyComponentUpdater,AvoidUnnecessaryBeforeUnloadCheckSync,Translate',
        '--disable-blink-features=AutomationControlled',
        '--exclude-switches=enable-automation',
        '--disable-infobars',
        '--window-size=1920,1080',
        '--user-agent=Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        // Additional stealth flags to avoid detection
        '--disable-blink-features=AutomationControlled',
        '--disable-features=IsolateOrigins,site-per-process',
        '--disable-features=ImprovedCookieControls',
        '--disable-features=TranslateUI',
        '--disable-ipc-flooding-protection',
        '--disable-renderer-backgrounding',
        '--disable-backgrounding-occluded-windows',
        '--disable-component-extensions-with-background-pages',
        '--disable-default-apps',
        '--mute-audio',
        '--no-default-browser-check',
        '--no-first-run',
        '--no-pings',
        '--no-zygote',
        '--use-mock-keychain',
        // Additional flags for headless mode in production
        ...(headless ? [
          '--disable-gpu',
          '--disable-software-rasterizer',
          '--disable-extensions',
          '--single-process' // May help in some production environments
        ] : [])
      ],
    };
    
    // Launch browser using Playwright's managed Chromium
    try {
      console.log('Attempting to launch browser...');
      this.browser = await chromium.launch(launchOptions);
      console.log('Browser instance created successfully');
      
      // Generate random viewport size to avoid fingerprinting
      const viewportWidth = 1920 + Math.floor(Math.random() * 100);
      const viewportHeight = 1080 + Math.floor(Math.random() * 100);
      
      this.context = await this.browser.newContext({
        viewport: { width: viewportWidth, height: viewportHeight },
        userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        locale: 'en-US',
        timezoneId: 'America/New_York',
        colorScheme: 'light',
        // Add stealth scripts to avoid detection
        javaScriptEnabled: true,
        extraHTTPHeaders: {
          'Accept-Language': 'en-US,en;q=0.9',
          'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,image/apng,*/*;q=0.8',
          'Accept-Encoding': 'gzip, deflate, br',
          'Connection': 'keep-alive',
          'Upgrade-Insecure-Requests': '1',
          'Sec-Fetch-Dest': 'document',
          'Sec-Fetch-Mode': 'navigate',
          'Sec-Fetch-Site': 'none',
          'Sec-Fetch-User': '?1',
          'Cache-Control': 'max-age=0',
          'DNT': '1' // Do Not Track
        },
      });
      
      console.log(`✓ Launched browser instance (${headless ? 'headless' : 'headed'})`);
    } catch (launchError) {
      // If launch fails, try with a unique profile directory as fallback
      console.error('⚠️ Standard launch failed:', launchError.message);
      console.log('Trying with unique profile directory as fallback...');
      const os = await import('os');
      const path = await import('path');
      const fs = await import('fs');
      
      // Use a unique profile directory with timestamp to avoid conflicts
      const userDataDir = path.join(os.homedir(), `.autoai-chrome-profile-${Date.now()}`);
      
      // Ensure directory exists
      if (!fs.existsSync(userDataDir)) {
        fs.mkdirSync(userDataDir, { recursive: true });
      }
      
      // Launch persistent context with unique user data directory
      const persistentOptions = {
        headless: headless,
        slowMo: headless ? 0 : 100,
        args: [
          '--start-maximized',
          '--disable-blink-features=AutomationControlled',
          '--disable-dev-shm-usage',
          '--no-sandbox',
          '--disable-setuid-sandbox',
          '--disable-gpu',
          '--disable-software-rasterizer',
          '--window-size=1920,1080',
          ...(headless ? ['--single-process'] : [])
        ],
        viewport: { width: 1920, height: 1080 },
        userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        colorScheme: 'light',
      };
      
      try {
      this.context = await chromium.launchPersistentContext(userDataDir, persistentOptions);
      
      // Get browser instance from context
      this.browser = this.context.browser();
      console.log('✓ Launched browser with unique profile directory');
      
      // Get first page from persistent context
      const pages = this.context.pages();
      if (pages.length > 0) {
        this.page = pages[0];
      } else {
        this.page = await this.context.newPage();
      }
      this.pages.set('main', this.page);
      this.activeTabId = 'main';
      } catch (fallbackError) {
        console.error('❌ Fallback launch also failed:', fallbackError.message);
        throw new Error(`Failed to launch browser: ${launchError.message}. Fallback also failed: ${fallbackError.message}`);
      }
    }
    
    // Create page after browser is launched (if not already created)
    if (!this.context) {
      throw new Error('Browser context not created');
    }
    
    if (!this.page) {
      this.page = await this.context.newPage();
      this.pages.set('main', this.page);
      this.activeTabId = 'main';
    }
    
    // Add stealth scripts to avoid bot detection (must be done after page creation)
    await this.page.addInitScript(() => {
      // Override webdriver property
      Object.defineProperty(navigator, 'webdriver', {
        get: () => false,
      });
      
      // Override plugins
      Object.defineProperty(navigator, 'plugins', {
        get: () => [1, 2, 3, 4, 5],
      });
      
      // Override languages
      Object.defineProperty(navigator, 'languages', {
        get: () => ['en-US', 'en'],
      });
      
      // Override permissions
      const originalQuery = window.navigator.permissions.query;
      window.navigator.permissions.query = (parameters) => (
        parameters.name === 'notifications' ?
          Promise.resolve({ state: Notification.permission }) :
          originalQuery(parameters)
      );
      
      // Chrome runtime
      window.chrome = {
        runtime: {},
      };
      
      // Override getParameter
      const getParameter = WebGLRenderingContext.prototype.getParameter;
      WebGLRenderingContext.prototype.getParameter = function(parameter) {
        if (parameter === 37445) {
          return 'Intel Inc.';
        }
        if (parameter === 37446) {
          return 'Intel Iris OpenGL Engine';
        }
        return getParameter.call(this, parameter);
      };
    });
    
    // Initialize Virtual Mouse (visual cursor and click feedback)
    this.virtualMouse = new VirtualMouse(this.page);
    await this.virtualMouse.enable();
    console.log('🖱️  Virtual mouse enabled - you will see a red cursor and click animations');
    
    // Initialize Vision Automation
    this.visionAutomation = new VisionAutomation(this.page);
    console.log('👁️  Vision automation enabled - human-like interactions');
    
    // Initialize Visual Scanner
    this.visualScanner = new VisualScanner(this.page);
    console.log('🔍 Visual scanner enabled - scans page before taking action');
    
    // Initialize DOM Inspector
    this.domInspector = new DOMInspector(this.page);
    
    // Initialize Web Scraper
    this.scraper = new WebScraper(this.page);
    
    // Initialize Selector Helper
    this.selectorHelper = new SelectorHelper(this.page);
    
    // Initialize Vision Provider (agent's eye) - automatic vision system
    // Can use different providers: 'gemini' (default), 'openai', 'hybrid'
    const visionProviderType = process.env.VISION_PROVIDER || 'gemini';
    
    try {
      if (visionProviderType === 'openai') {
        const OpenAIVisionProvider = (await import('../providers/vision-provider-openai.js')).default;
        this.visionProvider = new OpenAIVisionProvider();
        console.log('✓ OpenAI Vision Provider initialized');
      } else if (visionProviderType === 'ollama') {
        const OllamaVisionProvider = (await import('../providers/vision-provider-ollama.js')).default;
        this.visionProvider = new OllamaVisionProvider(process.env.OLLAMA_MODEL || 'llava');
        console.log('✓ Ollama Vision Provider (Local) initialized');
      } else if (visionProviderType === 'hybrid') {
        const HybridVisionProvider = (await import('../providers/vision-provider-hybrid.js')).default;
        this.visionProvider = new HybridVisionProvider(this.page);
        console.log('✓ Hybrid Vision Provider (Vision + DOM) initialized');
      } else {
        // Default: Gemini
        this.visionProvider = new VisionProvider('auto');
        console.log('✓ Gemini Vision Provider (Agent\'s Eye) initialized');
      }
    } catch (e) {
      console.warn('Vision provider not available:', e.message);
      console.warn('Falling back to Gemini...');
      try {
        this.visionProvider = new VisionProvider('auto');
      } catch (e2) {
        console.warn('All vision providers failed:', e2.message);
      }
    }
    
    // Initialize Vision Agent (legacy - for backward compatibility)
    try {
      this.visionAgent = new VisionAgent();
    } catch (e) {
      console.warn('Vision agent not available:', e.message);
    }
    
    // Suppress console warnings (CSP violations, etc.) - they're not our errors
    this.page.on('console', msg => {
      const text = msg.text();
      // Only log errors, ignore warnings about CSP, scripts, etc.
      if (msg.type() === 'error' && !text.includes('Content Security Policy') && 
          !text.includes('violates the following Content Security Policy')) {
        // Only log actual errors, not CSP warnings
      }
      // Suppress all console output to reduce noise
    });
    
    // Wait for page to be ready after creation
    await this.page.waitForLoadState('domcontentloaded');
    
    // Initialize OCR in background (non-blocking)
    this.initializeOCR().catch(() => {
      // Silent fail, OCR will initialize on first use
    });
    
    // Bring browser window to front so you can see it
    try {
      await this.page.bringToFront();
    } catch (e) {
      // Ignore if not supported on this platform
    }
    
    console.log('✓ Browser launched with DOM Inspector (VISIBLE - you can watch the automation)');
  }

  /**
   * Closes the browser instance and cleans up OCR worker
   * Note: For persistent contexts, we don't actually close - we just clean up references
   */
  async close() {
    // For persistent contexts, don't close the browser - just clean up references
    // This allows the browser to stay open and be reused
    if (this.context && this.context.browser()) {
      const browser = this.context.browser();
      if (browser && browser.isConnected()) {
        console.log('✓ Keeping browser open for reuse (persistent context)');
        // Don't close - just clean up page references
        this.page = null;
        // Keep context and browser alive for reuse
        return;
      }
    }
    
    // Only close if it's not a persistent context or if explicitly requested
    // Disable virtual mouse before closing
    if (this.virtualMouse) {
      await this.virtualMouse.disable();
      this.virtualMouse = null;
    }
    
    // Close all tabs (if pages Map exists)
    if (this.pages && this.pages instanceof Map) {
      for (const [tabId, page] of this.pages) {
        try {
          await page.close();
          console.log(`✓ Closed tab: ${tabId}`);
        } catch (error) {
          // Ignore cleanup errors
        }
      }
      this.pages.clear();
    } else if (this.page) {
      // Fallback: close single page if Map wasn't initialized
      try {
        await this.page.close();
      } catch (error) {
        // Ignore cleanup errors
      }
    }
    this.page = null;
    
    // Clean up OCR worker
    if (this.ocrWorker) {
      try {
        await this.ocrWorker.terminate();
        console.log('✓ OCR worker terminated');
      } catch (error) {
        // Ignore cleanup errors
      }
    }
    
    if (this.browser) {
      await this.browser.close();
      console.log('✓ Browser closed');
    }
  }

  /**
   * Normalizes a URL by adding protocol if missing
   * @param {string} url - URL to normalize
   * @returns {string} Normalized URL with protocol
   */
  normalizeUrl(url) {
    if (!url || typeof url !== 'string') {
      return url;
    }
    
    // Remove leading/trailing whitespace
    url = url.trim();
    
    // If URL already has a protocol, return as is
    if (/^https?:\/\//i.test(url)) {
      return url;
    }
    
    // If URL starts with //, add https:
    if (url.startsWith('//')) {
      return `https:${url}`;
    }
    
    // Otherwise, add https:// prefix
    return `https://${url}`;
  }

  /**
   * Gets the current page URL
   * @returns {Promise<string>} Current URL
   */
  async getCurrentUrl() {
    if (!this.page) throw new Error('Browser not launched');
    return this.page.url();
  }

  /**
   * Ensures page is fully loaded with CSS and resources
   * Waits for DOM, network, and CSS to be ready
   */
  async waitForPageReady() {
    if (!this.page) throw new Error('Browser not launched');
    
    try {
      // Wait for DOM to be ready
      await this.page.waitForLoadState('domcontentloaded', { timeout: 10000 });
      
      // For dynamic sites (Google Flights, etc.), networkidle never happens
      // Use a fixed delay instead to allow JS/CSS to initialize
      await this.page.waitForTimeout(800);
      
      // Only try networkidle for static pages (with shorter timeout)
      // Most modern SPAs never become networkidle - timeout is expected
      try {
        await this.page.waitForLoadState('networkidle', { timeout: 3000 });
      } catch (e) {
        // Networkidle timeout is expected for dynamic sites - not an error
        // Fall back to load event if available
        await this.page.waitForLoadState('load', { timeout: 5000 }).catch(() => {
          // Even load might not fire - that's okay for SPAs
        });
      }
      
      // Small additional wait to ensure CSS is applied and JavaScript has run
      await this.page.waitForTimeout(300);
      
      // Wait for any pending stylesheets to load
      await this.page.evaluate(() => {
        return Promise.all(
          Array.from(document.styleSheets).map(sheet => {
            return new Promise((resolve) => {
              if (sheet.href) {
                const link = document.querySelector(`link[href="${sheet.href}"]`);
                if (link && !link.sheet) {
                  link.onload = resolve;
                  link.onerror = resolve; // Resolve even on error to not block
                } else {
                  resolve();
                }
              } else {
                resolve();
              }
            });
          })
        );
      }).catch(() => {}); // Ignore errors in style sheet checking
      
    } catch (error) {
      console.warn('Warning: Page ready check timed out, continuing anyway');
    }
  }

  /**
   * Checks if current page is a CAPTCHA/robot detection page
   * @returns {Promise<boolean>} True if CAPTCHA detected
   */
  async isCaptchaPage() {
    if (!this.page) return false;
    
    try {
      const url = await this.page.url();
      const pageText = await this.page.evaluate(() => {
        return document.body.innerText || document.body.textContent || '';
      }).catch(() => '');
      
      // Check URL patterns
      const captchaUrlPatterns = [
        /google\.com\/sorry/,
        /captcha/,
        /recaptcha/,
        /challenge/,
        /verify.*robot/,
        /unusual.*traffic/
      ];
      
      if (captchaUrlPatterns.some(pattern => pattern.test(url.toLowerCase()))) {
        return true;
      }
      
      // Check page text patterns
      const captchaTextPatterns = [
        /unusual traffic/i,
        /verify you.*not a robot/i,
        /verify you're not a robot/i,
        /our systems have detected/i,
        /this page checks to see/i,
        /captcha/i,
        /recaptcha/i,
        /why did this happen/i,
        /automated queries/i
      ];
      
      if (captchaTextPatterns.some(pattern => pattern.test(pageText))) {
        return true;
      }
      
      return false;
    } catch (error) {
      return false;
    }
  }

  /**
   * Extracts detailed page information including structure and interactive elements
   * Uses OCR as fallback if design disappears
   * @returns {Promise<string>} Detailed page information
   */
  async getPageText() {
    if (!this.page) throw new Error('Browser not launched');
    
    try {
      // Check for CAPTCHA first
      const isCaptcha = await this.isCaptchaPage();
      if (isCaptcha) {
        console.warn('⚠️ CAPTCHA/Robot detection page detected');
        return 'CAPTCHA_PAGE_DETECTED: This page is blocking automated access. Please try a different approach or wait before retrying.';
      }
      
      // Ensure page is fully loaded before extracting text
      await this.waitForPageReady();
      
      // Check if design is intact (but be lenient)
      const designIntact = await this.isDesignIntact();
      
      // Only use OCR if design is clearly broken AND we can't get DOM text
      // First try to get DOM text normally
      let domText = '';
      try {
        // Try to get text from DOM first
        domText = await this.page.evaluate(() => {
          return document.body.innerText || document.body.textContent || '';
        });
      } catch (e) {
        // DOM access failed
      }
      
      // Only use OCR if design is broken AND we got very little text from DOM
      // Be more lenient - only warn if we really can't get text
      // Note: After fixing DOM mutation, CSS should never disappear, so this is likely a false positive
      if (!designIntact && domText.length < 50) {
        // Try to wait a bit more - sometimes design loads late (especially on Google Flights)
        await this.page.waitForTimeout(2000);
        const designStillBroken = !(await this.isDesignIntact());
        const stillNoText = (await this.page.evaluate(() => {
          return (document.body.innerText || document.body.textContent || '').length;
        })) < 50;
        
        // Only use OCR if we truly can't get text AND design is broken
        // This should be very rare now that we don't mutate DOM
        if (designStillBroken && stillNoText) {
          console.warn('⚠️  Page design appears broken and DOM text is minimal, using OCR fallback...');
          console.warn('   (This may be a false positive - CSS should remain intact)');
          
          // Take screenshot and use OCR
          try {
            const screenshotPath = join(process.cwd(), `ocr_screenshot_${Date.now()}.png`);
            await this.page.screenshot({ path: screenshotPath, fullPage: true });
            const ocrText = await this.extractTextFromScreenshot(screenshotPath);
            // Clean up
            try { unlinkSync(screenshotPath); } catch (e) {}
            
            if (ocrText && ocrText.length > 50) {
              return `PAGE TEXT (via OCR - design may be broken):\n${ocrText}\n\n⚠️ Note: Using OCR because page design disappeared. Try waiting or refreshing.`;
            }
          } catch (ocrError) {
            console.warn('OCR extraction failed:', ocrError.message);
          }
        }
      }
      
      // Get detailed DOM structure from inspector
      const domInfo = await this.domInspector.getFormattedDOMInfo();
      
      // Extract comprehensive page information from DOM
      // CRITICAL: Never mutate DOM during extraction - this destroys CSS/styles
      const pageInfo = await this.page.evaluate(() => {
        const info = {
          text: '',
          inputs: [],
          buttons: [],
          links: [],
          clickable: [],
        };

        // SAFE: Extract text without mutating DOM
        // Filter out script/style/noscript elements but don't remove them
        info.text = Array.from(document.body.querySelectorAll('*'))
          .filter(el => {
            // Only include visible elements that are not scripts/styles
            return el.offsetParent !== null &&
                   !['SCRIPT', 'STYLE', 'NOSCRIPT'].includes(el.tagName) &&
                   el.innerText && el.innerText.trim().length > 0;
          })
          .map(el => el.innerText.trim())
          .filter(text => text.length > 0)
          .join('\n')
          .substring(0, 3000); // Limit text size

        // Extract input fields with their attributes
        document.querySelectorAll('input, textarea, select').forEach((el, idx) => {
          const attrs = {};
          Array.from(el.attributes).forEach(attr => {
            attrs[attr.name] = attr.value;
          });
          
          // Generate possible selectors
          const selectors = [];
          if (el.id) selectors.push(`#${el.id}`);
          if (el.name) selectors.push(`input[name="${el.name}"]`);
          if (attrs.placeholder) selectors.push(`input[placeholder="${attrs.placeholder}"]`);
          if (attrs.type) selectors.push(`input[type="${attrs.type}"]`);
          if (attrs['aria-label']) selectors.push(`[aria-label="${attrs['aria-label']}"]`);
          
          info.inputs.push({
            index: idx,
            type: el.tagName.toLowerCase(),
            placeholder: attrs.placeholder || '',
            name: attrs.name || '',
            id: attrs.id || '',
            value: el.value || '',
            selectors: selectors.slice(0, 3), // Top 3 selectors
            visible: el.offsetParent !== null,
          });
        });

        // Extract buttons and clickable elements
        document.querySelectorAll('button, [role="button"], a, [onclick], [data-testid]').forEach((el, idx) => {
          const text = el.innerText?.trim() || el.textContent?.trim() || '';
          if (!text && !el.getAttribute('aria-label')) return; // Skip empty buttons
          
          const attrs = {};
          Array.from(el.attributes).forEach(attr => {
            attrs[attr.name] = attr.value;
          });
          
          const selectors = [];
          if (el.id) selectors.push(`#${el.id}`);
          if (attrs['data-testid']) selectors.push(`[data-testid="${attrs['data-testid']}"]`);
          if (attrs['aria-label']) selectors.push(`[aria-label="${attrs['aria-label']}"]`);
          if (text && text.length < 50) {
            // Use text content as selector (last resort)
            selectors.push(`text="${text.substring(0, 30)}"`);
          }
          
          info.clickable.push({
            text: text.substring(0, 50),
            tag: el.tagName.toLowerCase(),
            selectors: selectors.slice(0, 3),
            visible: el.offsetParent !== null,
          });
        });

        // Format as readable string
        let result = `PAGE TEXT:\n${info.text.substring(0, 3000)}\n\n`;
        
        if (info.inputs.length > 0) {
          result += `INPUT FIELDS:\n`;
          info.inputs.filter(i => i.visible).forEach(input => {
            result += `- ${input.type}${input.placeholder ? ` (placeholder: "${input.placeholder}")` : ''}${input.name ? ` (name: "${input.name}")` : ''}\n`;
            result += `  Selectors: ${input.selectors.join(' OR ')}\n`;
          });
          result += '\n';
        }

        if (info.clickable.length > 0) {
          result += `CLICKABLE ELEMENTS (first 20):\n`;
          info.clickable.filter(c => c.visible).slice(0, 20).forEach(clickable => {
            result += `- "${clickable.text}" (${clickable.tag})\n`;
            result += `  Selectors: ${clickable.selectors.join(' OR ')}\n`;
          });
        }

        return result;
      });
      
      // Combine DOM inspector info with page text
      const combinedInfo = `${domInfo}\n\n${pageInfo.trim()}`;
      
      return combinedInfo;
    } catch (error) {
      console.error('Error extracting page text:', error.message);
      return '';
    }
  }

  /**
   * Waits for autocomplete/dropdown to appear after filling an input
   * @param {string} inputSelector - The input selector that was filled
   * @param {number} timeout - Maximum time to wait
   * @returns {Promise<boolean>} True if dropdown appeared
   */
  async waitForDropdown(inputSelector, timeout = 3000) {
    if (!this.page) return false;
    
    try {
      // Common dropdown/autocomplete patterns
      const dropdownSelectors = [
        '[role="listbox"]',
        '[role="option"]',
        '.autocomplete',
        '.dropdown',
        '.suggestions',
        '[class*="dropdown"]',
        '[class*="autocomplete"]',
        '[class*="suggestion"]',
        '[id*="dropdown"]',
        '[id*="autocomplete"]',
      ];

      // Wait for any dropdown to appear
      for (const selector of dropdownSelectors) {
        try {
          await this.page.waitForSelector(selector, { 
            state: 'visible', 
            timeout: timeout 
          });
          await this.page.waitForTimeout(500); // Wait for animation
          return true;
        } catch (e) {
          // Continue to next selector
        }
      }
      
      // Also check for dynamically added elements near the input
      const hasDropdown = await this.page.evaluate((inputSel) => {
        const input = document.querySelector(inputSel);
        if (!input) return false;
        
        // Check for elements that appeared after input
        const parent = input.closest('form, div, section') || document.body;
        const dropdowns = parent.querySelectorAll('[role="listbox"], [role="option"], .autocomplete, .dropdown');
        return dropdowns.length > 0;
      }, inputSelector);
      
      if (hasDropdown) {
        await this.page.waitForTimeout(500);
        return true;
      }
      
      return false;
    } catch (error) {
      return false;
    }
  }

  /**
   * Tries to find and click an element by text content
   * Useful when selector is just text
   * @param {string} text - Text to find
   * @returns {Promise<string>} Result message
   */
  async clickByText(text) {
    if (!this.page) throw new Error('Browser not launched');
    
    try {
      // Try multiple strategies to find element by text
      const strategies = [
        // Strategy 1: Exact text match
        `text="${text}"`,
        // Strategy 2: Partial text match (case insensitive)
        `text=/.*${text}.*/i`,
        // Strategy 3: Contains text in aria-label
        `[aria-label*="${text}" i]`,
        // Strategy 4: Title attribute
        `[title*="${text}" i]`,
        // Strategy 5: Button with text
        `button:has-text("${text}")`,
        // Strategy 6: Link with text
        `a:has-text("${text}")`,
        // Strategy 7: Any element containing text
        `:has-text("${text}")`,
      ];

      for (const selector of strategies) {
        try {
          const element = this.page.locator(selector).first();
          const isVisible = await element.isVisible({ timeout: 2000 }).catch(() => false);
          if (isVisible) {
            await element.scrollIntoViewIfNeeded();
            await this.page.waitForTimeout(200);
            await element.click();
            await this.page.waitForTimeout(1000);
            await this.waitForPageReady();
            return `Clicked on element containing "${text}" using selector: ${selector}`;
          }
        } catch (e) {
          // Try next strategy
          continue;
        }
      }

      // Last resort: Try XPath
      try {
        const xpath = `//*[contains(text(), "${text}")]`;
        const element = this.page.locator(`xpath=${xpath}`).first();
        if (await element.isVisible({ timeout: 2000 })) {
          await element.scrollIntoViewIfNeeded();
          await element.click();
          await this.page.waitForTimeout(1000);
          await this.waitForPageReady();
          return `Clicked on element containing "${text}" using XPath`;
        }
      } catch (e) {
        // XPath also failed
      }

      throw new Error(`Could not find element with text "${text}"`);
    } catch (error) {
      return `Error clicking by text "${text}": ${error.message}`;
    }
  }

  /**
   * Captures screenshot for vision mode
   * @returns {Promise<Buffer>} Screenshot buffer
   */
  async captureScreenshot() {
    if (!this.page) throw new Error('Browser not launched');
    
    try {
      // Ensure page is ready before taking screenshot
      await this.page.waitForLoadState('domcontentloaded', { timeout: 5000 }).catch(() => {});
      
      // Take screenshot with better options for headless mode
      const screenshot = await this.page.screenshot({ 
        type: 'png', 
        fullPage: false,
        timeout: 10000 // Increase timeout for production
      });
      
      return screenshot;
    } catch (error) {
      console.error('Screenshot capture error:', error.message);
      // Try to take a screenshot even if page isn't fully loaded
      try {
        return await this.page.screenshot({ type: 'png', fullPage: false, timeout: 5000 });
      } catch (retryError) {
        console.error('Screenshot retry failed:', retryError.message);
        throw new Error(`Failed to capture screenshot: ${error.message}`);
      }
    }
  }

  /**
   * Enables vision-based mode
   * @param {boolean} enabled - Enable/disable vision mode
   */
  setVisionMode(enabled) {
    this.visionMode = enabled;
    console.log(`Vision mode: ${enabled ? 'ENABLED' : 'DISABLED'}`);
  }

  /**
   * Executes a browser action based on agent decision
   * @param {Object} action - Action object from agent
   * @param {string} action.type - Type of action
   * @param {Object} action.data - Action-specific data
   * @returns {Promise<string>} Observation result
   */
  async executeAction(action) {
    if (!this.page) throw new Error('Browser not launched');

    const { type, data } = action;

    try {
      switch (type) {
        case 'goto':
          // Normalize URL - add protocol if missing
          const normalizedUrl = this.normalizeUrl(data.url);
          
          // Navigate and wait for full page load including CSS
          await this.page.goto(normalizedUrl, { 
            waitUntil: 'domcontentloaded', 
            timeout: 30000 
          });
          // Ensure all resources including CSS are loaded
          await this.waitForPageReady();
          
          // Check for CAPTCHA/robot detection page immediately after navigation
          const isCaptcha = await this.isCaptchaPage();
          if (isCaptcha) {
            console.warn('🚫 CAPTCHA/Robot detection page detected after navigation');
            return `CAPTCHA_BLOCKED: Navigated to ${normalizedUrl} but encountered CAPTCHA/robot detection page. Cannot proceed with browser automation. Consider using research mode instead.`;
          }
          
          // Check for saved credentials and attempt auto-login
          try {
            const urlObj = new URL(normalizedUrl);
            const domain = urlObj.hostname.replace(/^www\./, '').toLowerCase(); // Remove www. prefix and normalize
            const creds = await this.sessionManager.getCredentials(domain, this.userId);
            
            if (creds) {
              console.log(`🔐 Found saved credentials for ${domain}, attempting auto-login...`);
              const loginSuccess = await this.sessionManager.autoLogin(this.page, domain, creds);
              if (loginSuccess) {
                await this.waitForPageReady();
                console.log(`✅ Auto-login successful for ${domain}`);
                
                // Check again for CAPTCHA after login
                const isCaptchaAfterLogin = await this.isCaptchaPage();
                if (isCaptchaAfterLogin) {
                  console.warn('🚫 CAPTCHA detected after login');
                  return `CAPTCHA_BLOCKED: Auto-login successful but page shows CAPTCHA. Cannot proceed.`;
                }
              } else {
                console.log(`⚠️ Auto-login failed for ${domain}, continuing normally`);
              }
            }
          } catch (error) {
            // Silently fail - credentials check shouldn't break navigation
            console.debug('Credential check failed:', error.message);
          }
          
          // Scan page and highlight interactive elements
          if (this.visualScanner) {
            try {
              const elements = await this.visualScanner.scanAndHighlight();
              await this.page.waitForTimeout(2000);
              await this.visualScanner.clearRectangles();
              console.log(`✅ Scanned ${elements.length} interactive elements`);
            } catch (e) {
              console.warn('Visual scan failed:', e.message);
            }
          }
          
          return `Navigated to ${normalizedUrl}`;

        case 'save_credentials':
          await this.sessionManager.saveCredentials(data.domain, data.email, data.password);
          return `Saved credentials for ${data.domain}`;

        case 'auto_login':
          const domain = new URL(this.page.url()).hostname.replace('www.', '');
          const creds = await this.sessionManager.getCredentials(domain, this.userId);
          if (creds) {
            const success = await this.sessionManager.autoLogin(this.page, domain, creds);
            return success ? `Auto-login successful for ${domain}` : `Auto-login failed for ${domain}`;
          }
          return `No saved credentials for ${domain}`;

        case 'click':
          // Try vision-based click first for more human-like behavior
          if (this.visionAutomation && data.selector && !data.selector.startsWith('#') && !data.selector.startsWith('.')) {
            try {
              const result = await this.visionAutomation.clickByVision(data.selector);
              if (!result.includes('Could not find')) {
                await this.page.waitForTimeout(1500);
                await this.waitForPageReady();
                return result;
              }
            } catch (e) {
              console.log('Vision click failed, falling back to selector');
            }
          }
          
          // Original selector-based click logic
          await this.waitForPageReady();
          
          let selector = data.selector.trim();
          
          // Fix invalid selectors with "OR" operators - convert to comma-separated
          if (selector.includes(' OR ')) {
            console.warn(`⚠️ Invalid selector with "OR" detected: ${selector}`);
            // Split by "OR" and clean up
            const parts = selector.split(/\s+OR\s+/i).map(s => s.trim()).filter(s => s);
            // Remove "text=" parts and handle them separately
            const cssSelectors = parts.filter(s => !s.startsWith('text=') && !s.startsWith('text"'));
            const textSelectors = parts.filter(s => s.startsWith('text=') || s.startsWith('text"'));
            
            // Try CSS selectors first (comma-separated)
            if (cssSelectors.length > 0) {
              selector = cssSelectors.join(', ');
              console.log(`✓ Fixed selector to: ${selector}`);
            } else if (textSelectors.length > 0) {
              // If only text selectors, extract text and use clickByText
              const textMatch = textSelectors[0].match(/text=["']([^"']+)["']/);
              if (textMatch) {
                return await this.clickByText(textMatch[1]);
              }
            }
          }
          
          // Check if selector is a text selector (Playwright-specific)
          if (selector.startsWith('text=') || selector.startsWith('text"') || selector.match(/^text=['"]/)) {
            // Extract text from selector
            const textMatch = selector.match(/text=["']([^"']+)["']/);
            if (textMatch) {
              const text = textMatch[1];
              // Use clickByText which handles text selectors properly
              return await this.clickByText(text);
            }
          }
          
          // Better selector detection - check if it's a CSS selector
          // CSS selectors typically start with: #, ., [, or tag name
          const isCSSSelector = /^[#.\[\w-]/.test(selector) || 
                                (selector.includes('[') && !selector.startsWith('text')) ||
                                /^(input|button|div|span|a|select|textarea)/i.test(selector);
          
          if (!isCSSSelector) {
            // Try to click by text content
            return await this.clickByText(selector);
          }
          
          try {
            // Handle comma-separated selectors (multiple options)
            let selectorsToTry = [selector];
            if (selector.includes(',')) {
              // Split by comma and try each selector
              selectorsToTry = selector.split(',').map(s => s.trim()).filter(s => s.length > 0);
            }
            
            let workingSelector = null;
            let locator = null;
            let lastError = null;
            
            // Try each selector until one works
            for (const sel of selectorsToTry) {
              try {
                // Check if selector matches multiple elements
                const count = await this.page.locator(sel).count();
                
                if (count > 1) {
                  // Use first() to handle multiple matches
                  locator = this.page.locator(sel).first();
                  await locator.waitFor({ state: 'visible', timeout: 5000 });
                } else if (count === 1) {
                  await this.page.waitForSelector(sel, { 
                    state: 'visible', 
                    timeout: 5000 
                  });
                  locator = this.page.locator(sel);
                } else {
                  throw new Error(`Selector "${sel}" matched 0 elements`);
                }
                
                // If we got here, selector is valid - use it
                workingSelector = sel;
                break;
              } catch (e) {
                lastError = e;
                // Try next selector in the list
                continue;
              }
            }
            
            // If all selectors failed, throw error
            if (!workingSelector || !locator) {
              throw lastError || new Error(`All selectors failed: ${selectorsToTry.join(', ')}`);
            }
            
            // Use the working selector
            selector = workingSelector;
            
            // Check if element is a select dropdown - needs special handling
            const tagName = await this.page.evaluate((sel) => {
              const el = document.querySelector(sel);
              return el ? el.tagName.toLowerCase() : null;
            }, selector);
            
            // Handle select elements differently - use selectOption instead of click
            if (tagName === 'select') {
              // For select elements, we need to use selectOption, not click
              // First, try to get the options
              const options = await this.page.evaluate((sel) => {
                const select = document.querySelector(sel);
                if (!select) return [];
                return Array.from(select.options).map(opt => ({
                  value: opt.value,
                  text: opt.text.trim(),
                  index: opt.index
                }));
              }, selector);
              
              if (options.length > 0) {
                // Try to find "Price: Low to High" or similar sorting options
                const priceOption = options.find(opt => {
                  const text = opt.text.toLowerCase();
                  return (text.includes('price') && (text.includes('low') || text.includes('ascending') || text.includes('cheapest'))) ||
                         (text.includes('low to high')) ||
                         (text.includes('price: low'));
                }) || options.find(opt => {
                  const text = opt.text.toLowerCase();
                  return text.includes('price') || text.includes('lowest');
                });
                
                if (priceOption) {
                  // Select the price option directly
                  await locator.selectOption(priceOption.value);
                  await this.page.waitForTimeout(2000);
                  await this.waitForPageReady();
                  return `✓ Selected "${priceOption.text}" in dropdown: ${selector}`;
                } else {
                  // If no price option found, try to select by index (usually index 1 or 2 for price sorting)
                  // Or just click to open and let user/agent see options
                  try {
                    // Try selecting second option (often price sorting)
                    if (options.length > 1) {
                      await locator.selectOption({ index: 1 });
                      await this.page.waitForTimeout(2000);
                      await this.waitForPageReady();
                      return `✓ Selected option ${options[1].text} in dropdown: ${selector}`;
                    }
                  } catch (e) {
                    // If that fails, just click to open
                  }
                  
                  // Fallback: click to open dropdown
                  await locator.click();
                  await this.page.waitForTimeout(1000);
                  await this.waitForPageReady();
                  return `Opened select dropdown: ${selector} (${options.length} options: ${options.slice(0, 5).map(o => o.text).join(', ')})`;
                }
              } else {
                // No options found, try clicking anyway
                await locator.click();
                await this.page.waitForTimeout(1000);
                await this.waitForPageReady();
                return `Clicked select element: ${selector} (no options detected)`;
              }
            }
            
            // For non-select elements, normal click
            // Show virtual mouse feedback before clicking (with error handling)
            if (this.virtualMouse) {
              try {
                await this.virtualMouse.animateClick(selector);
                await this.page.waitForTimeout(200); // Show animation
              } catch (vmError) {
                // Virtual mouse is optional - don't fail if it errors
                console.warn('Virtual mouse animation failed:', vmError.message);
              }
            }
            
            // Ensure element is stable (not moving/animating)
            await this.page.waitForTimeout(300);
            // Scroll element into view if needed
            await locator.scrollIntoViewIfNeeded();
            
            // Click the element
            await locator.click();
            // Wait for page to react (forms, navigation, etc.)
            await this.page.waitForTimeout(1500);
            // Ensure new content is loaded if page changed
            await this.waitForPageReady();
            
            const finalCount = await this.page.locator(selector).count();
            return `Clicked on element: ${selector}${finalCount > 1 ? ' (first of ' + finalCount + ' matches)' : ''}`;
          } catch (error) {
            // If CSS selector fails, try alternative strategies
            // Check if error is about invalid selector syntax
            if (error.message.includes('BADSTRING') || error.message.includes('Unsupported token') || error.message.includes('OR')) {
              // Try to extract text from the selector and use clickByText
              const textMatch = selector.match(/text=["']([^"']+)["']/);
              if (textMatch) {
                console.log(`⚠️ Invalid selector syntax, trying text-based click: ${textMatch[1]}`);
                return await this.clickByText(textMatch[1]);
              }
              
              // Try to find download button by text
              if (selector.toLowerCase().includes('download')) {
                console.log(`⚠️ Invalid selector, trying to find download button by text`);
                return await this.clickByText('Download');
              }
            }
            
            if (error.message.includes('Timeout') || error.message.includes('not found') || error.message.includes('strict mode violation')) {
              // Validate selector first and get suggestions
              if (this.selectorHelper) {
                const validation = await this.selectorHelper.validateSelector(selector);
                if (!validation.valid && validation.suggestions) {
                  console.warn(`Selector "${selector}" is invalid. Suggestions: ${validation.suggestions.join(', ')}`);
                  
                  // Try suggested selectors
                  for (const suggestion of validation.suggestions.slice(0, 3)) {
                    try {
                      const suggestedLocator = this.page.locator(suggestion).first();
                      if (await suggestedLocator.isVisible({ timeout: 2000 })) {
                        await suggestedLocator.scrollIntoViewIfNeeded();
                        await suggestedLocator.click();
                        await this.page.waitForTimeout(1500);
                        await this.waitForPageReady();
                        return `Clicked using suggested selector: ${suggestion}`;
                      }
                    } catch (e) {
                      // Try next suggestion
                      continue;
                    }
                  }
                }
              }
              
              console.warn(`Selector "${selector}" failed, trying alternatives...`);
              
              // Strategy 1: Try with different visibility states
              try {
                await this.page.waitForSelector(selector, { state: 'attached', timeout: 3000 });
                const element = this.page.locator(selector).first();
                const isVisible = await element.isVisible().catch(() => false);
                if (isVisible) {
                  await element.scrollIntoViewIfNeeded();
                  await element.click();
                  await this.page.waitForTimeout(1500);
                  await this.waitForPageReady();
                  return `Clicked on element: ${selector} (using attached state)`;
                }
              } catch (e) {
                // Continue to next strategy
              }
              
              // Strategy 2: Try as select element (for dropdowns)
              try {
                const selectElement = await this.page.locator(selector).first();
                const tagName = await this.page.evaluate((sel) => {
                  const el = document.querySelector(sel);
                  return el ? el.tagName.toLowerCase() : null;
                }, selector);
                
                if (tagName === 'select') {
                  // For select elements, use selectOption instead of click
                  await selectElement.scrollIntoViewIfNeeded();
                  // Just click to open dropdown, don't select yet
                  await selectElement.click();
                  await this.page.waitForTimeout(500);
                  await this.waitForPageReady();
                  return `Opened select dropdown: ${selector}`;
                }
              } catch (e) {
                // Continue to next strategy
              }
              
              // Strategy 3: Try extracting text from aria-label
              const ariaMatch = selector.match(/\[aria-label=["']([^"']+)["']\]/);
              if (ariaMatch) {
                const textToFind = ariaMatch[1];
                const result = await this.clickByText(textToFind);
                if (!result.includes('Error')) {
                  return result;
                }
              }
              
              // Strategy 4: Try with XPath if it's an ID
              if (selector.startsWith('#')) {
                const id = selector.substring(1);
                try {
                  const xpath = `//*[@id="${id}"]`;
                  const element = this.page.locator(`xpath=${xpath}`).first();
                  if (await element.isVisible({ timeout: 2000 })) {
                    await element.scrollIntoViewIfNeeded();
                    await element.click();
                    await this.page.waitForTimeout(1500);
                    await this.waitForPageReady();
                    return `Clicked on element: ${selector} (using XPath)`;
                  }
                } catch (e) {
                  // Continue
                }
              }
              
              // Strategy 5: Try as text-based click (last resort)
              const textResult = await this.clickByText(selector);
              if (!textResult.includes('Error')) {
                return textResult;
              }
              
              // If all strategies fail, provide helpful error
              const errorMsg = `All strategies failed for selector "${selector}". ` +
                `Element may not exist, be hidden, or require different interaction. ` +
                `Try using "inspect" action to see available selectors.`;
              console.error(errorMsg);
              throw new Error(errorMsg);
            }
            throw error;
          }

        case 'fill':
          // Wait for page to be ready first
          await this.waitForPageReady();
          
          // Check design before filling (but don't block if it seems okay)
          const designBefore = await this.isDesignIntact();
          
          // Only wait longer if design is clearly broken
          if (!designBefore) {
            // Quick check - can we still interact with elements?
            const canInteract = await this.page.evaluate(() => {
              const inputs = document.querySelectorAll('input, textarea');
              return inputs.length > 0 && Array.from(inputs).some(el => el.offsetParent !== null);
            });
            
            if (!canInteract) {
              console.warn('⚠️  Design appears broken, waiting longer...');
              await this.page.waitForTimeout(2000);
              await this.waitForPageReady();
            }
          }
          
          // Wait for input field to be visible and ready
          // Handle strict mode violations (multiple elements matching)
          let selectorToUse = data.selector;
          let locator = null;
          
          // Validate selector - reject generic selectors that match hidden elements
          const isGenericSelector = selectorToUse === 'input' || 
                                   selectorToUse === 'textarea' || 
                                   selectorToUse === 'select' ||
                                   selectorToUse === 'button' ||
                                   selectorToUse === 'a';
          
          if (isGenericSelector) {
            // Try to find visible input fields and use a more specific selector
            const visibleInputs = await this.page.evaluate(() => {
              const inputs = Array.from(document.querySelectorAll('input, textarea'));
              return inputs
                .filter(el => {
                  const rect = el.getBoundingClientRect();
                  const style = window.getComputedStyle(el);
                  return el.offsetParent !== null && 
                         rect.width > 0 && 
                         rect.height > 0 &&
                         style.visibility !== 'hidden' &&
                         style.display !== 'none' &&
                         el.type !== 'hidden' &&
                         el.type !== 'file' &&
                         !el.classList.contains('hidden');
                })
                .slice(0, 5)
                .map(el => {
                  const selectors = [];
                  if (el.id) selectors.push(`#${el.id}`);
                  if (el.name) selectors.push(`[name="${el.name}"]`);
                  if (el.placeholder) selectors.push(`[placeholder="${el.placeholder}"]`);
                  if (el.type) selectors.push(`input[type="${el.type}"]`);
                  return {
                    selector: selectors[0] || `input[type="${el.type}"]`,
                    type: el.type,
                    placeholder: el.placeholder || '',
                    name: el.name || ''
                  };
                });
            });
            
            if (visibleInputs.length > 0) {
              // Use the first visible input's specific selector
              selectorToUse = visibleInputs[0].selector;
              console.log(`⚠️  Generic selector "${data.selector}" replaced with "${selectorToUse}"`);
            } else {
              return `Error: Generic selector "${data.selector}" matches only hidden elements. Use a specific selector like #id, [name="..."], or [placeholder="..."]`;
            }
          }
          
          try {
            // Check if selector matches multiple elements
            const count = await this.page.locator(selectorToUse).count();
            
            if (count > 1) {
              // Filter to only visible, non-hidden inputs
              const visibleCount = await this.page.evaluate((sel) => {
                const elements = document.querySelectorAll(sel);
                return Array.from(elements).filter(el => {
                  const rect = el.getBoundingClientRect();
                  const style = window.getComputedStyle(el);
                  return el.offsetParent !== null && 
                         rect.width > 0 && 
                         rect.height > 0 &&
                         style.visibility !== 'hidden' &&
                         style.display !== 'none' &&
                         el.type !== 'hidden' &&
                         el.type !== 'file' &&
                         !el.classList.contains('hidden');
                }).length;
              }, selectorToUse);
              
              if (visibleCount === 0) {
                return `Error: Selector "${selectorToUse}" matches only hidden elements. Use a more specific selector.`;
              }
              
              // Use first visible element
              locator = this.page.locator(selectorToUse).filter({ hasNotText: '' }).first();
              await locator.waitFor({ state: 'visible', timeout: 10000 });
            } else {
              // Verify element is visible and not hidden
              const isVisible = await this.page.evaluate((sel) => {
                const el = document.querySelector(sel);
                if (!el) return false;
                const rect = el.getBoundingClientRect();
                const style = window.getComputedStyle(el);
                return el.offsetParent !== null && 
                       rect.width > 0 && 
                       rect.height > 0 &&
                       style.visibility !== 'hidden' &&
                       style.display !== 'none' &&
                       el.type !== 'hidden' &&
                       el.type !== 'file' &&
                       !el.classList.contains('hidden');
              }, selectorToUse);
              
              if (!isVisible) {
                return `Error: Selector "${selectorToUse}" matches a hidden element. Use a more specific selector for visible inputs.`;
              }
              
              await this.page.waitForSelector(selectorToUse, { 
                state: 'visible', 
                timeout: 10000 
              });
              locator = this.page.locator(selectorToUse);
            }
          } catch (e) {
            // Try alternative selector formats with .first()
            const alternatives = [
              `input[placeholder*="${data.value}"]`,
              `input[aria-label*="${data.value}"]`,
            ];
            
            for (const alt of alternatives) {
              try {
                const altCount = await this.page.locator(alt).count();
                if (altCount > 0) {
                  locator = this.page.locator(alt).first();
                  await locator.waitFor({ state: 'visible', timeout: 2000 });
                  selectorToUse = alt;
                  break;
                }
              } catch (err) {
                // Continue
              }
            }
            
            if (!locator) {
              throw e; // Re-throw if no alternative worked
            }
          }
          
          // Ensure we have a locator
          if (!locator) {
            locator = this.page.locator(selectorToUse).first();
          }
          
          // Ensure field is stable
          await this.page.waitForTimeout(300);
          
          // Scroll field into view (gently, don't trigger reloads)
          await locator.scrollIntoViewIfNeeded();
          await this.page.waitForTimeout(200);
          
          // Get field position for cursor placement
          const fieldBox = await locator.boundingBox();
          if (fieldBox) {
            // Use human-like mouse movement
            if (this.visionAutomation) {
              await this.visionAutomation.moveMouseHumanLike(fieldBox.x + fieldBox.width / 2, fieldBox.y + fieldBox.height / 2);
            } else {
              await this.page.mouse.move(fieldBox.x + fieldBox.width / 2, fieldBox.y + fieldBox.height / 2);
            }
            await this.page.waitForTimeout(100);
          }
          
          // Focus the field first (more natural)
          await locator.focus();
          await this.page.waitForTimeout(100);
          
          // Clear existing value properly - triple clear to ensure it's empty
          await this.page.keyboard.press('Control+A');
          await this.page.waitForTimeout(50);
          await this.page.keyboard.press('Backspace');
          await this.page.waitForTimeout(50);
          // Also use fill with empty string to ensure it's cleared
          await locator.fill('');
          await this.page.waitForTimeout(100);
          
          // Enhanced fill strategy for autocomplete fields (like Google Flights)
          // Try multiple approaches in order of reliability
          
          let fillSuccess = false;
          const fillValue = data.value;
          
          // Strategy 1: Use Playwright's type() method (best for autocomplete fields)
          // This is the recommended method for autocomplete - it triggers proper events
          try {
            // Clear first
            await locator.fill('');
            await this.page.waitForTimeout(150);
            
            // Focus the field
            await locator.focus();
            await this.page.waitForTimeout(100);
            
          // Use human-like typing
          if (this.visionAutomation) {
            await this.visionAutomation.typeHumanLike(fillValue);
          } else {
            await locator.type(fillValue, { delay: 100 });
          }
            await this.page.waitForTimeout(500); // Wait for autocomplete to process
            
            // For autocomplete fields, the value might not match exactly
            // Check if field has focus and something was typed, or if dropdown appeared
            const typedValue = await locator.inputValue().catch(() => '');
            const hasFocus = await this.page.evaluate((sel) => {
              const el = document.querySelector(sel);
              return el && document.activeElement === el;
            }, selectorToUse);
            
            // Check if autocomplete dropdown appeared (common for Google Flights)
            const hasDropdown = await this.waitForDropdown(selectorToUse, 1000);
            
            // Success if: value matches, OR field has focus and has some text, OR dropdown appeared
            if (typedValue.includes(fillValue) || 
                typedValue === fillValue || 
                (hasFocus && typedValue.length > 0) ||
                hasDropdown) {
              fillSuccess = true;
              console.log('✓ Fill successful using type() method');
            }
          } catch (e) {
            console.warn('⚠️  type() method failed, trying keyboard typing...');
          }
          
          // Strategy 2: Character-by-character with validation (if type() didn't work)
          if (!fillSuccess) {
            try {
              await locator.fill('');
              await this.page.waitForTimeout(100);
              await locator.focus();
              await this.page.waitForTimeout(100);
              
              let allCharactersWorked = true;
              
              for (let i = 0; i < fillValue.length; i++) {
                const char = fillValue[i];
                const expectedSoFar = fillValue.substring(0, i + 1);
                
                // Type character
                await this.page.keyboard.type(char, { delay: 60 });
                await this.page.waitForTimeout(80); // Wait longer for autocomplete
                
                // Check if character registered (be lenient - autocomplete might modify)
                const currentValue = await locator.inputValue().catch(() => '');
                
                // For autocomplete fields, the value might be modified by the field itself
                // So we check if our input is part of the value, or if it's growing
                if (currentValue.length >= i || currentValue.toLowerCase().includes(expectedSoFar.toLowerCase())) {
                  // Character registered or field is processing
                  continue;
                } else {
                  // Character might not have registered - but continue anyway
                  // Autocomplete fields sometimes don't show typed chars immediately
                  console.warn(`⚠️  Character "${char}" validation unclear, continuing...`);
                }
              }
              
              // Final check - wait a bit for autocomplete to process
              await this.page.waitForTimeout(500);
              const finalValue = await locator.inputValue().catch(() => '');
              
              // Check if dropdown appeared (indicates autocomplete is working)
              const hasDropdown = await this.waitForDropdown(selectorToUse, 1000);
              const hasFocus = await this.page.evaluate((sel) => {
                const el = document.querySelector(sel);
                return el && document.activeElement === el;
              }, selectorToUse);
              
              // For autocomplete, success if:
              // - Value matches or contains our input
              // - OR dropdown appeared (autocomplete is working)
              // - OR field has focus and has text (typing is working)
              if (finalValue.length > 0 || 
                  fillValue.toLowerCase().includes(finalValue.toLowerCase()) || 
                  finalValue.toLowerCase().includes(fillValue.toLowerCase()) ||
                  hasDropdown ||
                  (hasFocus && finalValue.length > 0)) {
                fillSuccess = true;
                console.log('✓ Fill successful using character-by-character typing');
              }
            } catch (e) {
              console.warn('⚠️  Character-by-character typing failed:', e.message);
            }
          }
          
          // Strategy 3: Direct fill() method (simplest, works for most fields)
          if (!fillSuccess) {
            try {
              await locator.fill('');
              await this.page.waitForTimeout(100);
              await locator.fill(fillValue);
              await this.page.waitForTimeout(300);
              
              const filledValue = await locator.inputValue().catch(() => '');
              if (filledValue.includes(fillValue) || filledValue === fillValue) {
                fillSuccess = true;
                console.log('✓ Fill successful using fill() method');
              }
            } catch (e) {
              console.warn('⚠️  fill() method failed:', e.message);
            }
          }
          
          // Strategy 4: Screenshot + cursor approach (last resort)
          if (!fillSuccess) {
            console.log('📸 All typing methods failed, using screenshot + cursor approach...');
            const screenshotPath = join(process.cwd(), `fill_retry_${Date.now()}.png`);
            
            // Take screenshot of the field area for debugging
            if (fieldBox) {
              await this.page.screenshot({ 
                path: screenshotPath, 
                clip: {
                  x: Math.max(0, fieldBox.x - 50),
                  y: Math.max(0, fieldBox.y - 50),
                  width: fieldBox.width + 100,
                  height: fieldBox.height + 100,
                }
              });
              
              // Move cursor to center of field (visual feedback)
              await this.page.mouse.move(
                fieldBox.x + fieldBox.width / 2, 
                fieldBox.y + fieldBox.height / 2
              );
              await this.page.waitForTimeout(200);
              
              // Double-click to select all, then type
              await this.page.mouse.click(
                fieldBox.x + fieldBox.width / 2, 
                fieldBox.y + fieldBox.height / 2,
                { clickCount: 2 }
              );
              await this.page.waitForTimeout(200);
              
              // Ensure field is focused
              await locator.focus();
              await this.page.waitForTimeout(200);
              
              // Try typing with keyboard after mouse click
              await this.page.keyboard.press('Control+A');
              await this.page.waitForTimeout(100);
              await this.page.keyboard.type(fillValue, { delay: 100 });
              await this.page.waitForTimeout(500);
              
              // Verify
              const finalValue = await locator.inputValue().catch(() => '');
              if (finalValue.includes(fillValue) || finalValue === fillValue || finalValue.length > 0) {
                fillSuccess = true;
                console.log('✓ Fill successful using screenshot + cursor approach');
              } else {
                console.warn('⚠️  All fill strategies failed - field may be read-only or require special handling');
              }
              
              // Clean up screenshot after a delay (for debugging)
              setTimeout(() => {
                try { unlinkSync(screenshotPath); } catch (e) {}
              }, 5000);
            } else {
              // No field box - try one more direct approach
              await locator.fill(fillValue);
              fillSuccess = true; // Assume it worked
            }
          }
          
          // Wait for any autocomplete to trigger
          await this.page.waitForTimeout(500);
          
          // Trigger input event (but not change, as that might reload)
          await locator.dispatchEvent('input');
          await this.page.waitForTimeout(300);
          
          // Check if design is still intact after filling
          const designAfter = await this.isDesignIntact();
          
          if (!designAfter && designBefore) {
            console.warn('⚠️  Design disappeared after filling! Waiting to stabilize...');
            // Try to wait for page to stabilize
            await this.page.waitForTimeout(2000);
            await this.waitForPageReady();
          }
          
          // Wait for autocomplete/dropdown to appear
          await this.waitForDropdown(selectorToUse, 3000);
          
          // Small wait for any validation or UI updates
          await this.page.waitForTimeout(500);
          
          // Verify the value was set correctly
          const actualValue = await locator.inputValue().catch(() => '');
          const valueMatch = actualValue.includes(data.value);
          
          return `Filled "${data.value}" into ${selectorToUse}${valueMatch ? '' : ' (value may not have been set correctly)'}${!designAfter && designBefore ? ' (design may have been affected)' : ''}`;

        case 'select':
          // Select option in dropdown
          if (!data.selector || !data.option) {
            return 'Error: select action requires selector and option';
          }
          
          await this.waitForPageReady();
          
          try {
            const locator = this.page.locator(data.selector).first();
            await locator.waitFor({ state: 'visible', timeout: 10000 });
            await locator.scrollIntoViewIfNeeded();
            
            // Try to select by value, text, or index
            if (data.option.value) {
              await locator.selectOption(data.option.value);
            } else if (data.option.text) {
              await locator.selectOption({ label: data.option.text });
            } else if (data.option.index !== undefined) {
              await locator.selectOption({ index: data.option.index });
            } else {
              await locator.selectOption(data.option);
            }
            
            await this.page.waitForTimeout(2000);
            await this.waitForPageReady();
            return `Selected option in ${data.selector}`;
          } catch (error) {
            return `Error selecting option: ${error.message}`;
          }

        case 'wait':
          await this.page.waitForTimeout(data.milliseconds || 1000);
          return `Waited ${data.milliseconds}ms`;

        case 'extract':
          // Ensure page is fully loaded before extracting
          await this.waitForPageReady();
          
          let pageText = '';
          let extractionMethod = 'primary';
          
          try {
            // PRIMARY METHOD: Try DOM-based extraction
            pageText = await this.getPageText();
            extractionMethod = 'DOM-based';
          } catch (error) {
            console.warn('Primary extraction failed, trying backup method:', error.message);
            
            // BACKUP METHOD 1: Simple text extraction from body
            try {
              pageText = await this.page.evaluate(() => {
                // Remove script and style elements
                const scripts = document.querySelectorAll('script, style, noscript');
                scripts.forEach(el => el.remove());
                
                // Get all text content
                const bodyText = document.body.innerText || document.body.textContent || '';
                
                // Get main content areas (article, main, content sections)
                const mainContent = document.querySelector('article, main, [role="main"], .content, .main-content');
                const mainText = mainContent ? (mainContent.innerText || mainContent.textContent || '') : '';
                
                // Combine and clean
                const fullText = mainText || bodyText;
                return fullText.trim().replace(/\s+/g, ' ').substring(0, 50000);
              });
              extractionMethod = 'backup-simple';
            } catch (e2) {
              console.warn('Backup extraction failed, trying OCR:', e2.message);
              
              // BACKUP METHOD 2: OCR from screenshot
              try {
                const screenshotPath = join(process.cwd(), `extract_backup_${Date.now()}.png`);
                await this.page.screenshot({ path: screenshotPath, fullPage: true });
                pageText = await this.extractTextFromScreenshot(screenshotPath);
                extractionMethod = 'OCR';
                // Clean up
                try { unlinkSync(screenshotPath); } catch (e) {}
              } catch (e3) {
                // LAST RESORT: Return URL and basic info
                pageText = `Unable to extract content. URL: ${this.page.url()}\nPage title: ${await this.page.title()}`;
                extractionMethod = 'minimal';
              }
            }
          }
          
          // Format the extracted content
          const extractionResult = `Extracted page content (${pageText.length} chars) using ${extractionMethod} method\n\n${pageText}`;
          
          // Also get detailed DOM inspection if requested and available
          if (data.useInspector !== false && extractionMethod === 'DOM-based') {
            try {
              const domInfo = await this.domInspector.getFormattedDOMInfo();
              return `${extractionResult}\n\nDOM Structure:\n${domInfo}`;
            } catch (e) {
              // DOM inspection failed, return text only
              return extractionResult;
            }
          }
          
          return extractionResult;

        case 'scrape':
          // Web scraping action - extract structured data
          await this.waitForPageReady();
          
          // Additional wait for YouTube if needed
          if (this.page.url().includes('youtube.com') && data.schema?.channels) {
            await this.page.waitForTimeout(2000); // Extra wait for YouTube
            // Scroll to trigger lazy loading
            await this.page.evaluate(() => {
              window.scrollTo(0, 300);
            });
            await this.page.waitForTimeout(1000);
            await this.page.evaluate(() => {
              window.scrollTo(0, 0);
            });
            await this.page.waitForTimeout(1000);
          }
          
          if (!this.scraper) {
            this.scraper = new WebScraper(this.page);
          }
          
          try {
            let scrapedData = {};
            
            if (data.schema) {
              // Use provided schema for structured scraping
              scrapedData = await this.scraper.scrape(data.schema);
            } else if (data.selector && data.fields) {
              // Scrape list with field mapping
              scrapedData = await this.scraper.scrapeList(data.selector, data.fields);
            } else if (data.type === 'all') {
              // Scrape all text
              scrapedData = { text: await this.scraper.scrapeAllText() };
            } else {
              // Default: scrape common elements
              scrapedData = await this.scraper.scrape({
                links: { selector: 'a[href]', limit: 20 },
                images: { selector: 'img[src]', limit: 10 },
                text: { selector: 'body' }
              });
            }
            
            // Check if scraping failed
            if (scrapedData.error) {
              return `Error scraping: ${scrapedData.error}${scrapedData.details ? '. ' + scrapedData.details : ''}`;
            }
            
            // Check if no data found
            const hasData = Object.keys(scrapedData).some(key => {
              const value = scrapedData[key];
              return Array.isArray(value) ? value.length > 0 : value && typeof value === 'object' ? Object.keys(value).length > 0 : !!value;
            });
            
            if (!hasData) {
              return `No data found to scrape. The page may not contain the expected data structure. URL: ${this.page.url()}`;
            }
            
            // Export to JSON if requested
            if (data.export) {
              const filename = data.filename || `scraped_data_${Date.now()}.json`;
              const filePath = await this.scraper.exportToJSON(scrapedData, filename);
              return `Scraped data exported to: ${filePath}\n\nData preview:\n${JSON.stringify(scrapedData, null, 2).substring(0, 1000)}`;
            }
            
            return `Scraped data:\n${JSON.stringify(scrapedData, null, 2)}`;
          } catch (error) {
            return `Error scraping: ${error.message}. The page may be loading dynamically or the structure may have changed.`;
          }

        case 'inspect':
          // Inspect a specific element
          if (!data.selector) {
            return 'Error: inspect action requires a selector in data.selector';
          }
          await this.waitForPageReady();
          
          // First validate the selector
          let validationInfo = '';
          if (this.selectorHelper) {
            const validation = await this.selectorHelper.validateSelector(data.selector);
            if (!validation.valid) {
              validationInfo = `\n⚠️ Selector Validation: ${validation.error || 'Invalid selector'}\n`;
              if (validation.suggestions && validation.suggestions.length > 0) {
                validationInfo += `Suggested fixes:\n${validation.suggestions.map(s => `  - ${s}`).join('\n')}\n`;
              }
              
              // Try to find by text if selector contains text
              const textMatch = data.selector.match(/text=['"]([^'"]+)['"]/);
              if (textMatch) {
                const text = textMatch[1];
                const alternatives = await this.selectorHelper.findSelectorsByText(text);
                if (alternatives.length > 0) {
                  validationInfo += `\nFound ${alternatives.length} elements with text "${text}":\n`;
                  alternatives.slice(0, 5).forEach((alt, idx) => {
                    validationInfo += `  ${idx + 1}. ${alt.tag} - Selectors: ${alt.selectors.slice(0, 2).join(', ')}\n`;
                  });
                }
              }
            }
          }
          
          const elementInfo = await this.domInspector.inspectElement(data.selector);
          
          if (elementInfo.error) {
            return `Error inspecting element: ${elementInfo.error}${validationInfo}`;
          }
          
          if (!elementInfo) {
            // Try debug mode
            if (this.selectorHelper) {
              const debugInfo = await this.selectorHelper.debugSelector(data.selector);
              return `Element not found: ${data.selector}${validationInfo}\n\nDebug info: ${JSON.stringify(debugInfo, null, 2)}`;
            }
            return `Element not found: ${data.selector}${validationInfo}`;
          }
          
          // Highlight the element
          await this.domInspector.highlightElement(data.selector, 2000);
          
          let inspectResult = `Element Inspection: ${data.selector}\n`;
          inspectResult += `Tag: ${elementInfo.tag}\n`;
          inspectResult += `Text: "${elementInfo.text}"\n`;
          inspectResult += `Visible: ${elementInfo.visible}\n`;
          inspectResult += `Position: (${elementInfo.position.x}, ${elementInfo.position.y}) Size: ${elementInfo.position.width}x${elementInfo.position.height}\n`;
          inspectResult += `Selectors: ${elementInfo.selectors.join(' OR ')}\n`;
          if (elementInfo.xpath) inspectResult += `XPath: ${elementInfo.xpath}\n`;
          
          return inspectResult;

        case 'vision_click':
          // Vision-based click - click at coordinates from vision model
          if (!data.x || !data.y) {
            return 'Error: vision_click requires x and y coordinates';
          }
          
          try {
            // Move mouse to position (visual feedback)
            await this.page.mouse.move(data.x, data.y);
            await this.page.waitForTimeout(300);
            
            // Verify element exists at coordinates before clicking
            const elementAtPoint = await this.page.evaluate((x, y) => {
              const element = document.elementFromPoint(x, y);
              if (element) {
                const rect = element.getBoundingClientRect();
                return {
                  tag: element.tagName.toLowerCase(),
                  id: element.id || null,
                  classes: element.className || null,
                  text: element.innerText?.substring(0, 50) || null,
                  isInput: ['INPUT', 'TEXTAREA'].includes(element.tagName),
                  isButton: element.tagName === 'BUTTON' || element.getAttribute('role') === 'button',
                  centerX: rect.left + rect.width / 2,
                  centerY: rect.top + rect.height / 2,
                  width: rect.width,
                  height: rect.height
                };
              }
              return null;
            }, data.x, data.y);
            
            // If element found, use its center for more accurate clicking
            let clickX = data.x;
            let clickY = data.y;
            
            if (elementAtPoint) {
              // Use center of element for more accurate click
              clickX = Math.round(elementAtPoint.centerX);
              clickY = Math.round(elementAtPoint.centerY);
              console.log(`🎯 Found ${elementAtPoint.tag} at (${data.x}, ${data.y}), clicking center at (${clickX}, ${clickY})`);
            } else {
              console.warn(`⚠️  No element found at (${data.x}, ${data.y}), clicking anyway`);
            }
            
            // Move to exact position
            await this.page.mouse.move(clickX, clickY);
            await this.page.waitForTimeout(200);
            
            // Click at coordinates
            await this.page.mouse.click(clickX, clickY);
            await this.page.waitForTimeout(500);
            
            // Verify click worked (for inputs, check if focused)
            if (elementAtPoint && elementAtPoint.isInput) {
              const isFocused = await this.page.evaluate((x, y) => {
                const element = document.elementFromPoint(x, y);
                return element && document.activeElement === element;
              }, clickX, clickY);
              
              if (isFocused) {
                await this.waitForPageReady();
                return `✓ Vision click at (${clickX}, ${clickY}) - Input focused`;
              } else {
                // Try clicking again with slight offset
                await this.page.mouse.click(clickX + 5, clickY + 5);
                await this.page.waitForTimeout(500);
                await this.waitForPageReady();
                return `Vision click at (${clickX}, ${clickY}) - Retried`;
              }
            }
            
            await this.waitForPageReady();
            return `✓ Vision click at (${clickX}, ${clickY})`;
          } catch (error) {
            return `Error in vision click: ${error.message}`;
          }

        case 'vision_type':
          // Vision-based typing - type text at current position
          if (!data.text) {
            return 'Error: vision_type requires text';
          }
          
          try {
            // Type the text character by character (human-like)
            await this.page.keyboard.type(data.text, { delay: 50 });
            await this.page.waitForTimeout(500);
            return `Vision typed: "${data.text}"`;
          } catch (error) {
            return `Error in vision type: ${error.message}`;
          }

        case 'vision_scroll':
          // Vision-based scrolling
          const direction = data.direction || 'down';
          const amount = data.amount || 300;
          
          try {
            if (direction === 'down') {
              await this.page.mouse.wheel(0, amount);
            } else if (direction === 'up') {
              await this.page.mouse.wheel(0, -amount);
            } else if (direction === 'right') {
              await this.page.mouse.wheel(amount, 0);
            } else if (direction === 'left') {
              await this.page.mouse.wheel(-amount, 0);
            }
            await this.page.waitForTimeout(500);
            return `Vision scrolled ${direction}`;
          } catch (error) {
            return `Error in vision scroll: ${error.message}`;
          }

        case 'ocr':
          // Explicitly use OCR to extract text from screenshot
          // Useful when design disappears or DOM extraction fails
          const screenshotPath = join(process.cwd(), `ocr_extract_${Date.now()}.png`);
          await this.page.screenshot({ path: screenshotPath, fullPage: false });
          const ocrText = await this.extractTextFromScreenshot(screenshotPath);
          // Clean up
          try { unlinkSync(screenshotPath); } catch (e) {}
          return `OCR extracted text (${ocrText.length} chars): ${ocrText.substring(0, 1000)}`;

        case 'finish':
          return `Task completed: ${data.message || 'Goal achieved'}`;

        default:
          throw new Error(`Unknown action type: ${type}`);
      }
    } catch (error) {
      return `Error executing ${type}: ${error.message}`;
    }
  }

  /**
   * Takes a screenshot for debugging
   * @param {string} filename - Screenshot filename
   */
  async screenshot(filename = 'screenshot.png') {
    if (!this.page) throw new Error('Browser not launched');
    await this.page.screenshot({ path: filename, fullPage: true });
    console.log(`✓ Screenshot saved: ${filename}`);
  }

  /**
   * Executes vision-based action
   * @param {Object} actionData - Vision action data from decision
   * @returns {Promise<string>} Result message
   */
  async executeVisionAction(actionData) {
    if (!this.visionProvider && !this.visionAgent) {
      throw new Error('Vision provider not initialized');
    }

    // actionData should have type and data properties
    const actionType = actionData.type;
    const data = actionData.data || {};
    
    switch (actionType) {
      case 'goto':
        // Navigate to URL
        if (!data.url) {
          return 'Error: goto action requires url in data.url';
        }
        return await this.executeAction({ type: 'goto', data: { url: data.url } });
      
      case 'click':
        if (!data.x || !data.y) {
          return 'Error: click action requires x and y coordinates';
        }
        return await this.executeAction({ type: 'vision_click', data: { x: data.x, y: data.y } });
      
      case 'type':
        if (!data.text) {
          return 'Error: type action requires text';
        }
        return await this.executeAction({ type: 'vision_type', data: { text: data.text } });
      
      case 'scroll':
        return await this.executeAction({ type: 'vision_scroll', data: { 
          direction: data.direction || 'down',
          amount: data.amount || 300
        } });
      
      case 'wait':
        await this.page.waitForTimeout(data.milliseconds || 1000);
        return `Waited ${data.milliseconds || 1000}ms`;
      
      case 'finish':
        return await this.executeAction({ type: 'finish', data: { message: data.message || 'Task completed' } });
      
      default:
        return `Unknown vision action: ${actionType}. Available: goto, click, type, scroll, wait, finish`;
    }
  }

  /**
   * Gets vision-based decision from screenshot
   * Uses the agent's "eye" (Vision Provider) to see and decide
   * @param {Object} context - Current context
   * @returns {Promise<Object>} Vision decision
   */
  async getVisionDecision(context) {
    // Prefer new Vision Provider (agent's eye)
    if (this.visionProvider) {
      const screenshot = await this.captureScreenshot();
      return await this.visionProvider.seeAndDecide(context, screenshot);
    }
    
    // Fallback to legacy Vision Agent
    if (this.visionAgent) {
      const screenshot = await this.captureScreenshot();
      return await this.visionAgent.decideActionFromScreenshot(context, screenshot);
    }

    throw new Error('No vision provider available');
  }

  /**
   * Describe what's on the screen (agent's eye sees)
   * @returns {Promise<string>} Description of screen
   */
  async describeScreen() {
    if (!this.visionProvider) {
      throw new Error('Vision provider not initialized');
    }
    
    const screenshot = await this.captureScreenshot();
    return await this.visionProvider.describeScreen(screenshot);
  }

  /**
   * Find element on screen by description
   * @param {string} description - What to find (e.g., "search button", "login form")
   * @returns {Promise<Object>} Coordinates if found
   */
  async findElementOnScreen(description) {
    if (!this.visionProvider) {
      throw new Error('Vision provider not initialized');
    }
    
    const screenshot = await this.captureScreenshot();
    return await this.visionProvider.findElement(screenshot, description);
  }
}

export default BrowserController;

