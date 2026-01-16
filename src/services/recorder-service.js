import { chromium } from 'playwright';
import { existsSync, mkdirSync, writeFileSync, readFileSync, readdirSync, unlinkSync } from 'fs';
import { join } from 'path';
import GeminiService from './gemini-service.js';

/**
 * Recorder Service - Record and replay browser interactions using Playwright codegen
 * 
 * Features:
 * - Start/stop recording user interactions
 * - Save recordings as executable Playwright scripts
 * - Replay recordings with same Chrome profile
 * - List all available recordings
 */
class RecorderService {
  constructor(options = {}) {
    this.recordingsDir = options.recordingsDir || join(process.cwd(), 'recordings');
    this.userDataDir = options.userDataDir || '/home/brilworks/.config/google-chrome/Profile 3';
    this.debug = options.debug || false;
    
    // Active recording state
    this.activeRecording = null;
    this.recordingContext = null;
    this.recordingBrowser = null;
    
    // Initialize Gemini for parameter detection
    try {
      this.gemini = new GeminiService();
    } catch (error) {
      console.warn('⚠️  Gemini not available, parameterization disabled:', error.message);
      this.gemini = null;
    }
    
    // Ensure recordings directory exists
    if (!existsSync(this.recordingsDir)) {
      mkdirSync(this.recordingsDir, { recursive: true });
      console.log(`📁 Created recordings directory: ${this.recordingsDir}`);
    }
  }

  /**
   * Start recording a new session
   * @param {string} recordingName - Name for this recording
   * @param {string} startUrl - Optional URL to start recording from
   * @returns {Promise<Object>} Recording session info
   */
  async startRecording(recordingName, startUrl = 'https://www.google.com') {
    if (this.activeRecording) {
      throw new Error('A recording is already in progress. Stop it first.');
    }

    // Sanitize recording name
    const sanitizedName = recordingName.replace(/[^a-zA-Z0-9-_]/g, '_');
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    const fileName = `${sanitizedName}_${timestamp}.js`;
    const filePath = join(this.recordingsDir, fileName);

    console.log(`\n🔴 Starting recording: ${recordingName}`);
    console.log(`📝 Output file: ${filePath}`);
    console.log(`🌐 Start URL: ${startUrl}`);

    try {
      // Launch browser with persistent context (same profile as agent)
      // On production (Render), use bundled Chromium instead of system Chrome
      const isProduction = process.env.NODE_ENV === 'production' || !process.env.DISPLAY;
      const useSystemChrome = existsSync(this.userDataDir) && !isProduction;
      
      // Note: --no-sandbox is not supported when using channel: 'chrome' (system Chrome)
      // But it's needed for bundled Chromium in restricted environments
      const contextOptions = {
        headless: false, // Recording always needs headed mode
        ...(useSystemChrome ? { channel: 'chrome' } : {}),
        args: [
          ...(useSystemChrome ? [] : ['--no-sandbox']), // Only use --no-sandbox with bundled Chromium
          '--disable-dev-shm-usage',
          '--disable-blink-features=AutomationControlled',
          '--disable-features=IsolateOrigins,site-per-process'
        ],
        viewport: { width: 1920, height: 1080 },
        userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
        ignoreDefaultArgs: ['--enable-automation']
      };

      if (useSystemChrome) {
        console.log(`✓ Using Chrome profile: ${this.userDataDir}`);
        this.recordingContext = await chromium.launchPersistentContext(
          this.userDataDir,
          contextOptions
        );
        this.recordingBrowser = this.recordingContext.browser();
      } else {
        console.log(`⚠️  Using bundled Chromium (production mode or no profile)`);
        this.recordingBrowser = await chromium.launch({ 
          headless: false,
          args: contextOptions.args
        });
        this.recordingContext = await this.recordingBrowser.newContext({
          viewport: contextOptions.viewport,
          userAgent: contextOptions.userAgent,
          ignoreHTTPSErrors: true
        });
      }

      // Start recording using Playwright's built-in code generation
      // This captures all interactions: clicks, fills, navigation, etc.
      await this.recordingContext.exposeBinding('recordingActive', () => true);

      const page = this.recordingContext.pages()[0] || await this.recordingContext.newPage();
      
      // Navigate to start URL
      await page.goto(startUrl);

      // Store recording metadata
      this.activeRecording = {
        name: recordingName,
        fileName,
        filePath,
        startUrl,
        startTime: new Date().toISOString(),
        actions: []
      };

      // Listen to page events to capture actions
      this._attachRecordingListeners(page);

      console.log(`✅ Recording started! Perform your actions in the browser...`);
      console.log(`   Use stopRecording() to finish and save the script.\n`);

      return {
        success: true,
        recording: {
          name: recordingName,
          fileName,
          startUrl,
          startTime: this.activeRecording.startTime
        }
      };

    } catch (error) {
      console.error(`❌ Failed to start recording: ${error.message}`);
      
      // Cleanup on error
      if (this.recordingContext) {
        await this.recordingContext.close().catch(() => {});
      }
      if (this.recordingBrowser) {
        await this.recordingBrowser.close().catch(() => {});
      }
      
      this.activeRecording = null;
      this.recordingContext = null;
      this.recordingBrowser = null;
      
      throw error;
    }
  }

  /**
   * Attach event listeners to capture user actions
   * @private
   */
  _attachRecordingListeners(page) {
    const actions = this.activeRecording.actions;progress

    // Capture page navigation
    page.on('framenavigated', async (frame) => {
      if (frame === page.mainFrame()) {
        actions.push({
          type: 'goto',
          url: frame.url(),
          timestamp: Date.now()
        });
        console.log(`  📍 Navigate → ${frame.url()}`);
      }
    });

    // Capture clicks
    page.on('click', async (event) => {
      // Not directly available, we'll use page.evaluate instead
    });

    // Inject recording script into page to capture DOM interactions
    page.addInitScript(() => {
      window.recordedActions = [];
      
      // Capture clicks (including Send buttons, etc)
      document.addEventListener('click', (e) => {
        const target = e.target;
        let selector = window.getUniqueSelector(target);
        const text = target.textContent?.trim();
        
        // For buttons with text, store text separately for hasText matching
        let clickText = null;
        if ((target.tagName === 'BUTTON' || target.tagName === 'A' || target.getAttribute('role') === 'button') && text) {
          clickText = text.substring(0, 50);
        }
        
        window.recordedActions.push({
          type: 'click',
          selector,
          text: clickText,
          tagName: target.tagName.toLowerCase(),
          ariaLabel: target.getAttribute('aria-label'),
          timestamp: Date.now()
        });
        
        console.log('🖱️ Clicked:', selector, clickText ? `("${clickText}")` : '');
      }, true);
      
      // Capture form submissions
      document.addEventListener('submit', (e) => {
        const form = e.target;
        window.recordedActions.push({
          type: 'submit',
          selector: window.getUniqueSelector(form),
          timestamp: Date.now()
        });
        console.log('📤 Form submitted');
      }, true);

      // Capture input changes
      document.addEventListener('input', (e) => {
        const target = e.target;
        if (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable) {
          const selector = window.getUniqueSelector(target);
          const value = target.value || target.textContent || target.innerText;
          window.recordedActions.push({
            type: 'fill',
            selector,
            value: value,
            isContentEditable: target.isContentEditable,
            timestamp: Date.now()
          });
        }
      }, true);
      
      // Capture Enter key presses (common for sending messages)
      document.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && !e.shiftKey) {
          const target = e.target;
          if (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable) {
            window.recordedActions.push({
              type: 'pressEnter',
              selector: window.getUniqueSelector(target),
              timestamp: Date.now()
            });
            console.log('⌨️ Enter pressed');
          }
        }
      }, true);

      // Helper to generate unique selector (improved for dynamic UIs)
      window.getUniqueSelector = (element) => {
        // Priority 1: ID
        if (element.id) return `#${element.id}`;
        
        // Priority 2: Name attribute
        if (element.name) return `[name="${element.name}"]`;
        
        // Priority 3: Placeholder for inputs
        if (element.placeholder) return `[placeholder="${element.placeholder}"]`;
        
        // Priority 4: Data attributes (common in React apps like Instagram)
        for (const attr of element.attributes) {
          if (attr.name.startsWith('data-') && attr.value && attr.value.length < 50) {
            return `[${attr.name}="${attr.value}"]`;
          }
        }
        
        // Priority 5: ARIA labels
        if (element.getAttribute('aria-label')) {
          return `[aria-label="${element.getAttribute('aria-label')}"]`;
        }
        
        // Priority 6: Button/link text (for Send buttons, etc)
        if (element.tagName === 'BUTTON' || element.tagName === 'A') {
          const text = element.textContent?.trim();
          if (text && text.length < 30) {
            // Store text separately for hasText filter
            return `${element.tagName.toLowerCase()}[data-text="${text}"]`;
          }
        }
        
        // Priority 7: Type attribute for inputs/buttons
        if (element.type) {
          return `${element.tagName.toLowerCase()}[type="${element.type}"]`;
        }
        
        // Priority 8: Role attribute
        if (element.getAttribute('role')) {
          return `[role="${element.getAttribute('role')}"]`;
        }
        
        // Fallback: CSS path (but keep it short)
        const path = [];
        let current = element;
        while (current && current.nodeType === Node.ELEMENT_NODE && path.length < 3) {
          let selector = current.nodeName.toLowerCase();
          if (current.className && typeof current.className === 'string') {
            const classes = current.className.trim().split(/\s+/).filter(c => !c.match(/^[a-z]\d+$/)); // Skip generated classes
            if (classes.length > 0) {
              selector += '.' + classes.slice(0, 2).join('.');
            }
          }
          path.unshift(selector);
          current = current.parentNode;
        }
        return path.join(' > ');
      };
    });

    // Poll for recorded actions every 2 seconds
    this._pollInterval = setInterval(async () => {
      try {
        const newActions = await page.evaluate(() => {
          const actions = window.recordedActions || [];
          window.recordedActions = [];
          return actions;
        });
        
        newActions.forEach(action => {
          actions.push(action);
          if (action.type === 'click') {
            console.log(`  🖱️  Click → ${action.selector}`);
          } else if (action.type === 'fill') {
            console.log(`  ⌨️  Fill → ${action.selector} = "${action.value.substring(0, 30)}..."`);
          }
        });
      } catch (error) {
        // Page might be closed or navigating
      }
    }, 2000);
  }

  /**
   * Stop recording and save the generated script
   * @returns {Promise<Object>} Saved recording info
   */
  async stopRecording() {
    if (!this.activeRecording) {
      throw new Error('No active recording to stop');
    }

    console.log(`\n⏹️  Stopping recording: ${this.activeRecording.name}`);

    try {
      // Clear polling interval
      if (this._pollInterval) {
        clearInterval(this._pollInterval);
        this._pollInterval = null;
      }

      // Get final actions from page
      const pages = this.recordingContext.pages();
      if (pages.length > 0) {
        try {
          const finalActions = await pages[0].evaluate(() => {
            return window.recordedActions || [];
          });
          this.activeRecording.actions.push(...finalActions);
        } catch (error) {
          // Ignore evaluation errors
        }
      }

      // Use Gemini to detect parameters in recorded actions
      const parameters = await this._detectParameters(this.activeRecording);
      
      // Generate executable Playwright script with parameters
      const script = this._generatePlaywrightScript(this.activeRecording, parameters);
      
      // Save to file
      writeFileSync(this.activeRecording.filePath, script, 'utf-8');
      
      console.log(`✅ Recording saved to: ${this.activeRecording.filePath}`);
      console.log(`📊 Captured ${this.activeRecording.actions.length} actions\n`);

      const recordingInfo = {
        name: this.activeRecording.name,
        fileName: this.activeRecording.fileName,
        filePath: this.activeRecording.filePath,
        startUrl: this.activeRecording.startUrl,
        startTime: this.activeRecording.startTime,
        endTime: new Date().toISOString(),
        actionsCount: this.activeRecording.actions.length
      };

      // Close browser
      await this.recordingContext.close().catch(() => {});
      if (this.recordingBrowser) {
        await this.recordingBrowser.close().catch(() => {});
      }

      // Clear state
      this.activeRecording = null;
      this.recordingContext = null;
      this.recordingBrowser = null;

      return {
        success: true,
        recording: recordingInfo
      };

    } catch (error) {
      console.error(`❌ Failed to stop recording: ${error.message}`);
      throw error;
    }
  }

  /**
   * Use Gemini AI to detect parameterizable values in recorded actions
   * @private
   */
  async _detectParameters(recording) {
    if (!this.gemini) {
      return { parameters: [], mappings: {} };
    }

    try {
      console.log('\n🤖 Analyzing recording with Gemini AI...');
      
      // Extract all fill actions (these likely contain parameters)
      const fillActions = recording.actions.filter(a => a.type === 'fill');
      
      if (fillActions.length === 0) {
        return { parameters: [], mappings: {} };
      }

      // Build context for Gemini
      const actionsSummary = fillActions.map((a, i) => ({
        index: i,
        selector: a.selector,
        value: a.value,
        timestamp: a.timestamp
      }));

      const prompt = `Analyze this recorded browser automation workflow and identify which values should be parameterizable.

Recording name: ${recording.name}
Start URL: ${recording.startUrl}
Fill actions captured:
${JSON.stringify(actionsSummary, null, 2)}

Task: Identify which values are likely to be reused with different inputs (e.g., search terms, names, messages).

Examples:
- If user searched for "Virat Kohli", this should be {{SEARCH_NAME}} parameter
- If user typed a message "Hello", this should be {{MESSAGE_TEXT}} parameter
- If user entered an email, this should be {{EMAIL}} parameter

Respond in JSON format:
{
  "parameters": [
    {
      "name": "SEARCH_NAME",
      "description": "Name to search for",
      "defaultValue": "Virat Kohli",
      "actionIndices": [0]
    }
  ]
}

Only include values that make sense to parameterize (not random IDs, URLs, etc).`;

      const result = await this.gemini._generateJson(prompt);
      
      // Build mappings for easy lookup
      const mappings = {};
      result.parameters.forEach(param => {
        param.actionIndices.forEach(idx => {
          if (fillActions[idx]) {
            mappings[fillActions[idx].timestamp] = {
              paramName: param.name,
              defaultValue: param.defaultValue
            };
          }
        });
      });

      console.log(`✅ Detected ${result.parameters.length} parameter(s):`);
      result.parameters.forEach(p => {
        console.log(`   - {{${p.name}}}: ${p.description} (default: "${p.defaultValue}")`);
      });

      return {
        parameters: result.parameters || [],
        mappings
      };

    } catch (error) {
      console.warn('⚠️  Parameter detection failed:', error.message);
      return { parameters: [], mappings: {} };
    }
  }

  /**
   * Generate executable Playwright script from recorded actions
   * @private
   */
  _generatePlaywrightScript(recording, parameterInfo = { parameters: [], mappings: {} }) {
    const { name, startUrl, actions } = recording;
    const { parameters, mappings } = parameterInfo;
    
    // Generate parameter documentation
    let paramDoc = '';
    if (parameters.length > 0) {
      paramDoc = `// Parameters (can be customized on replay):
${parameters.map(p => `//   {{${p.name}}}: ${p.description} (default: "${p.defaultValue}")`).join('\n')}
//
// To replay with custom parameters:
//   node ${recording.fileName.replace('.js', '')}.js --params '{"${parameters[0].name}": "New Value"}'
//
`;
    }
    
    let script = `// Recording: ${name}
// Generated: ${new Date().toISOString()}
// Start URL: ${startUrl}
${paramDoc}import { chromium } from 'playwright';

// Default parameter values
const DEFAULT_PARAMS = ${JSON.stringify(
  parameters.reduce((acc, p) => {
    acc[p.name] = p.defaultValue;
    return acc;
  }, {}),
  null,
  2
)};

async function replay(customParams = {}) {
  // Merge custom params with defaults
  const params = { ...DEFAULT_PARAMS, ...customParams };
  
  console.log('🔄 Replaying recording: ${name}');
  if (Object.keys(params).length > 0) {
    console.log('📝 Parameters:', JSON.stringify(params, null, 2));
  }
  
  // Launch browser
  // Try to use Chrome profile if available, otherwise use bundled Chromium
  const userDataDir = '/home/brilworks/.config/google-chrome/Profile 3';
  
  let context;
  try {
    // Try to use system Chrome with profile (if available)
    context = await chromium.launchPersistentContext(userDataDir, {
      headless: false,
      channel: 'chrome',
      args: [
        '--disable-dev-shm-usage',
        '--disable-blink-features=AutomationControlled',
        '--disable-features=IsolateOrigins,site-per-process'
      ],
      viewport: { width: 1920, height: 1080 },
      ignoreDefaultArgs: ['--enable-automation']
    });
  } catch (error) {
    // Fallback to bundled Chromium (for production/cloud environments)
    console.log('⚠️  Using bundled Chromium (Chrome profile not available)');
    const browser = await chromium.launch({
      headless: false,
      args: [
        '--no-sandbox',
        '--disable-dev-shm-usage',
        '--disable-blink-features=AutomationControlled',
        '--disable-features=IsolateOrigins,site-per-process'
      ]
    });
    context = await browser.newContext({
      viewport: { width: 1920, height: 1080 },
      ignoreHTTPSErrors: true
    });
  }
  
  const page = context.pages()[0] || await context.newPage();
  
  try {
    // Navigate to start URL
    await page.goto('${startUrl}');
    await page.waitForLoadState('load');
    console.log('✓ Navigated to ${startUrl}');
    await page.waitForTimeout(1000);
    
`;

    // Group consecutive fills to the same selector
    const processedActions = [];
    for (let i = 0; i < actions.length; i++) {
      const action = actions[i];
      
      if (action.type === 'fill') {
        // Look ahead for more fills to same selector
        let j = i + 1;
        while (j < actions.length && actions[j].type === 'fill' && actions[j].selector === action.selector) {
          j++;
        }
        // Use the last value
        const lastFill = actions[j - 1];
        processedActions.push(lastFill);
        i = j - 1;
      } else {
        processedActions.push(action);
      }
    }

    // Generate code for each action
    processedActions.forEach((action, index) => {
      if (action.type === 'goto') {
        script += `    // Navigate to ${action.url}\n`;
        script += `    await page.goto('${action.url}');\n`;
        script += `    await page.waitForLoadState('load');\n`;
        script += `    await page.waitForTimeout(1000);\n`;
        script += `    console.log('✓ Navigated to ${action.url}');\n\n`;
      } 
      else if (action.type === 'click') {
        let selector = action.selector.replace(/'/g, "\\'");
        const text = action.text;
        const ariaLabel = action.ariaLabel;
        const elementVar = `element${index}`; // Unique variable name per action
        
        // Helper function to generate robust click code with waits and scrolling
        const generateClickCode = (locatorCode, comment, timeout = 10000, varName = elementVar) => {
          return `    const ${varName} = ${locatorCode};
    try {
      // Wait for element to be visible and attached
      await ${varName}.waitFor({ state: 'visible', timeout: ${timeout} });
      // Scroll element into view
      await ${varName}.scrollIntoViewIfNeeded();
      // Small delay to ensure element is ready
      await page.waitForTimeout(200);
      // Click the element
      await ${varName}.click({ timeout: ${timeout} });
      console.log('✓ Clicked: ${comment}');
    } catch (e) {
      console.log('⚠️  Click failed: ${comment} - ' + e.message);
      // Try force click as fallback
      try {
        await ${varName}.click({ force: true, timeout: 5000 });
        console.log('✓ Clicked (force): ${comment}');
      } catch (e2) {
        console.log('⚠️  Force click also failed: ${comment}');
      }
    }`;
        };
        
        // For buttons with text or aria-label, use more robust selectors
        if (text || ariaLabel) {
          const comment = text || ariaLabel;
          script += `    // Click: ${comment}\n`;
          script += `    try {\n`;
          
          // Try multiple strategies
          if (text) {
            script += `      // Try clicking by text\n`;
            script += `      let clicked = false;\n`;
            script += `      try {\n`;
            script += generateClickCode(
              `page.getByText('${text.replace(/'/g, "\\'").replace(/"/g, '\\"')}', { exact: false }).first()`,
              comment,
              5000,
              `${elementVar}_text`
            );
            script += `\n        clicked = true;\n`;
            script += `      } catch (e1) {\n`;
            if (ariaLabel) {
              script += `        // Try by aria-label\n`;
              script += `        try {\n`;
              script += generateClickCode(
                `page.locator('[aria-label="${ariaLabel.replace(/'/g, "\\'")}"]').first()`,
                comment,
                5000,
                `${elementVar}_aria`
              );
              script += `\n          clicked = true;\n`;
              script += `        } catch (e2) {\n`;
            }
            script += `          // Fallback to selector\n`;
            script += generateClickCode(
              `page.locator('${selector}').first()`,
              comment,
              5000,
              `${elementVar}_selector`
            );
            script += `\n          clicked = true;\n`;
            if (ariaLabel) {
              script += `        }\n`;
            }
            script += `      }\n`;
          } else if (ariaLabel) {
            script += generateClickCode(
              `page.locator('[aria-label="${ariaLabel.replace(/'/g, "\\'")}"]').first()`,
              comment,
              10000,
              elementVar
            );
          }
          
          script += `    } catch (e) {\n`;
          script += `      console.log('⚠️  Click failed: ${comment}');\n`;
          script += `    }\n`;
        } else {
          script += `    // Click: ${selector}\n`;
          script += generateClickCode(
            `page.locator('${selector}').first()`,
            selector,
            10000
          );
        }
        script += `    await page.waitForTimeout(800);\n\n`;
      }
      else if (action.type === 'pressEnter') {
        const selector = action.selector.replace(/'/g, "\\'");
        script += `    // Press Enter\n`;
        script += `    try {\n`;
        script += `      await page.locator('${selector}').first().press('Enter');\n`;
        script += `      console.log('✓ Pressed Enter');\n`;
        script += `    } catch (e) {\n`;
        script += `      console.log('⚠️  Enter press failed');\n`;
        script += `    }\n`;
        script += `    await page.waitForTimeout(1000);\n\n`;
      }
      else if (action.type === 'submit') {
        const selector = action.selector.replace(/'/g, "\\'");
        script += `    // Submit form\n`;
        script += `    try {\n`;
        script += `      await page.locator('${selector}').first().evaluate(form => form.submit());\n`;
        script += `      console.log('✓ Form submitted');\n`;
        script += `    } catch (e) {\n`;
        script += `      console.log('⚠️  Form submit failed');\n`;
        script += `    }\n`;
        script += `    await page.waitForTimeout(1000);\n\n`;
      }
      else if (action.type === 'fill') {
        const selector = action.selector.replace(/'/g, "\\'");
        let value = action.value.replace(/'/g, "\\'").replace(/\n/g, '\\n');
        const isContentEditable = action.isContentEditable;
        
        // Check if this value should be parameterized
        const paramMapping = mappings[action.timestamp];
        if (paramMapping) {
          // Use parameter instead of hardcoded value
          value = `\${params.${paramMapping.paramName}}`;
          script += `    // Fill: ${selector} (parameterized as {{${paramMapping.paramName}}})\n`;
        } else {
          script += `    // Fill: ${selector}\n`;
        }
        
        script += `    try {\n`;
        if (isContentEditable) {
          // ContentEditable elements (Instagram/Facebook message boxes)
          script += `      // ContentEditable element (Instagram/Facebook style)\n`;
          script += `      const elem = await page.locator('${selector}').first();\n`;
          script += `      await elem.click();\n`;
          script += `      await page.waitForTimeout(200);\n`;
          script += `      await elem.evaluate((el, text) => {\n`;
          script += `        el.textContent = text;\n`;
          script += `        el.dispatchEvent(new Event('input', { bubbles: true }));\n`;
          script += `      }, \`${value}\`);\n`;
        } else {
          // Regular input/textarea
          script += `      await page.locator('${selector}').first().fill(\`${value}\`);\n`;
        }
        script += `      console.log('✓ Filled: ${selector}');\n`;
        script += `    } catch (e) {\n`;
        script += `      console.log('⚠️  Fill failed: ${selector}', e.message);\n`;
        script += `    }\n`;
        script += `    await page.waitForTimeout(500);\n\n`;
      }
    });

    script += `    console.log('✅ Replay completed!');
    
  } catch (error) {
    console.error('❌ Replay failed:', error.message);
  } finally {
    // Keep browser open for inspection
    console.log('\\n👁️  Browser kept open for inspection. Press Ctrl+C to close.');
    await new Promise(() => {}); // Keep alive
  }
}

// Parse command line arguments for custom parameters
const args = process.argv.slice(2);
const paramsIndex = args.indexOf('--params');
let customParams = {};

if (paramsIndex !== -1 && args[paramsIndex + 1]) {
  try {
    customParams = JSON.parse(args[paramsIndex + 1]);
    console.log('📥 Loaded custom parameters:', customParams);
  } catch (error) {
    console.error('❌ Invalid params JSON:', error.message);
  }
}

replay(customParams).catch(console.error);
`;

    return script;
  }

  /**
   * List all available recordings
   * @returns {Array} List of recording files
   */
  listRecordings() {
    try {
      const files = readdirSync(this.recordingsDir)
        .filter(file => file.endsWith('.js'))
        .map(file => {
          const filePath = join(this.recordingsDir, file);
          const content = readFileSync(filePath, 'utf-8');
          
          // Extract metadata from comments
          const nameMatch = content.match(/\/\/ Recording: (.+)/);
          const dateMatch = content.match(/\/\/ Generated: (.+)/);
          const urlMatch = content.match(/\/\/ Start URL: (.+)/);
          
          // Extract parameters from comments
          // Look for lines like: //   {{SEARCH_NAME}}: Name to search for (default: "Virat Kohli")
          const params = {};
          const paramRegex = /\/\/\s+\{\{(\w+)\}\}:.+?\(default:\s*"([^"]*)"\)/g;
          let match;
          while ((match = paramRegex.exec(content)) !== null) {
            params[match[1]] = match[2]; // e.g., { SEARCH_NAME: "Virat Kohli" }
          }
          
          return {
            fileName: file,
            filePath,
            name: nameMatch ? nameMatch[1] : file.replace('.js', ''),
            generatedDate: dateMatch ? dateMatch[1] : null,
            startUrl: urlMatch ? urlMatch[1] : null,
            params: Object.keys(params).length > 0 ? params : null
          };
        })
        .sort((a, b) => b.generatedDate?.localeCompare(a.generatedDate || '') || 0);

      return files;
    } catch (error) {
      console.error(`❌ Failed to list recordings: ${error.message}`);
      return [];
    }
  }

  /**
   * Replay a saved recording with optional custom parameters
   * @param {string} fileName - Name of the recording file to replay
   * @param {Object} customParams - Custom parameter values to override defaults
   * @returns {Promise<Object>} Replay result
   */
  /**
   * Fix old recordings that have variable redeclaration issues
   * @param {string} filePath - Path to the recording file
   */
  _fixOldRecording(filePath) {
    try {
      let content = readFileSync(filePath, 'utf-8');
      const originalContent = content;
      
      // Check if file has the old pattern (multiple "let element" or "const element15" etc.)
      const hasDuplicateElements = /const element\d+ =/g.test(content) && 
        (content.match(/const element\d+ =/g) || []).length > 1 &&
        content.match(/const element(\d+) =/g)?.some((_, i, arr) => {
          const nums = arr.map(m => parseInt(m.match(/element(\d+)/)?.[1] || '0'));
          return new Set(nums).size !== nums.length; // Check if all numbers are the same
        });
      
      if (hasDuplicateElements || /let element =/.test(content)) {
        console.log('🔧 Fixing old recording format...');
        
        // Replace all element declarations with unique numbers
        let counter = 0;
        const elementMap = new Map();
        
        // First pass: replace all declarations
        content = content.replace(/const element\d+ =/g, () => {
          const varName = `element${counter}`;
          elementMap.set(counter, varName);
          counter++;
          return `const ${varName} =`;
        });
        
        content = content.replace(/let element =/g, () => {
          const varName = `element${counter}`;
          elementMap.set(counter, varName);
          counter++;
          return `const ${varName} =`;
        });
        
        // Second pass: replace references in each scope
        // This is complex, so we'll use a simpler approach - replace all 'element.' with the last declared variable
        // For a more robust solution, we'd need to parse the AST, but this should work for most cases
        const elementDeclarations = Array.from(content.matchAll(/const (element\d+) =/g));
        let lastElementVar = 'element0';
        
        for (let i = 0; i < elementDeclarations.length; i++) {
          const currentVar = elementDeclarations[i][1];
          const nextVar = i + 1 < elementDeclarations.length ? elementDeclarations[i + 1][1] : null;
          const startPos = elementDeclarations[i].index;
          const endPos = nextVar ? content.indexOf(`const ${nextVar} =`, startPos) : content.length;
          
          // Replace 'element.' and standalone 'element' in this scope
          const scope = content.substring(startPos, endPos);
          const fixedScope = scope
            .replace(/\belement\./g, `${currentVar}.`)
            .replace(/\belement\)/g, `${currentVar})`)
            .replace(/\belement,/g, `${currentVar},`)
            .replace(/\belement\b(?!\d)/g, currentVar);
          
          content = content.substring(0, startPos) + fixedScope + content.substring(endPos);
          lastElementVar = currentVar;
        }
        
        if (content !== originalContent) {
          writeFileSync(filePath, content, 'utf-8');
          console.log('✅ Fixed old recording format');
        }
      }
    } catch (error) {
      console.warn(`⚠️  Could not fix old recording format: ${error.message}`);
    }
  }

  async replayRecording(fileName, customParams = {}) {
    const filePath = join(this.recordingsDir, fileName);
    
    if (!existsSync(filePath)) {
      throw new Error(`Recording not found: ${fileName}`);
    }

    // Fix old recordings before replaying
    this._fixOldRecording(filePath);

    console.log(`\n▶️  Replaying recording: ${fileName}`);
    if (Object.keys(customParams).length > 0) {
      console.log(`📝 Custom parameters:`, JSON.stringify(customParams, null, 2));
    }
    
    try {
      // Import and execute the recording script
      const { spawn } = await import('child_process');
      
      // Build command with parameters
      const args = [filePath];
      if (Object.keys(customParams).length > 0) {
        args.push('--params', JSON.stringify(customParams));
      }
      
      console.log(`🔧 Spawn command: node ${args.join(' ')}`);
      
      return new Promise((resolve, reject) => {
        const child = spawn('node', args, {
          cwd: process.cwd(),
          stdio: 'inherit'
        });

        child.on('error', (error) => {
          console.error(`❌ Replay failed: ${error.message}`);
          reject(error);
        });

        child.on('exit', (code) => {
          if (code === 0) {
            console.log(`✅ Replay completed successfully`);
            resolve({ success: true, fileName, customParams });
          } else {
            reject(new Error(`Replay exited with code ${code}`));
          }
        });
      });

    } catch (error) {
      console.error(`❌ Failed to replay: ${error.message}`);
      throw error;
    }
  }

  /**
   * Delete a recording
   * @param {string} fileName - Name of the recording file to delete
   */
  deleteRecording(fileName) {
    const filePath = join(this.recordingsDir, fileName);
    
    if (!existsSync(filePath)) {
      throw new Error(`Recording not found: ${fileName}`);
    }

    try {
      unlinkSync(filePath);
      console.log(`🗑️  Deleted recording: ${fileName}`);
      return { success: true, fileName };
    } catch (error) {
      console.error(`❌ Failed to delete recording: ${error.message}`);
      throw error;
    }
  }

  /**
   * Check if recording is in progress
   */
  isRecording() {
    return this.activeRecording !== null;
  }

  /**
   * Get current recording status
   */
  getRecordingStatus() {
    if (!this.activeRecording) {
      return { recording: false };
    }

    return {
      recording: true,
      name: this.activeRecording.name,
      fileName: this.activeRecording.fileName,
      startTime: this.activeRecording.startTime,
      actionsCount: this.activeRecording.actions.length,
      duration: Date.now() - new Date(this.activeRecording.startTime).getTime()
    };
  }
}

export default RecorderService;
