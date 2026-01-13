import BrowserController from './browser-controller.js';
import GeminiService from './gemini-service.js';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import { mkdir } from 'fs/promises';
import EventEmitter from 'events';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

/**
 * Main Browser Agent
 * Orchestrates browser automation and decision making using Gemini AI
 */
class BrowserAgent extends EventEmitter {
  constructor(userId, goal, options = {}) {
    super();
    this.userId = userId;
    this.goal = goal;
    this.options = options;
    this.credentialsData = options.credentials || {};
    this.sessionId = options.sessionId || `session-${Date.now()}`;
    this.browser = null;
    this.gemini = new GeminiService();
    this.actionHistory = [];
    this.status = 'initialized';
    this.maxSteps = 30;
    
    // Setup screenshot directory
    this.screenshotDir = join(__dirname, '../../public/screenshots');
    this.screenshotPath = join(this.screenshotDir, `${this.sessionId}.png`);
  }

  /**
   * Send update to listeners via events
   */
  sendUpdate(eventType, data = null) {
    const update = {
      type: eventType,
      timestamp: Date.now()
    };
    
    if (data) {
      Object.assign(update, data);
    }
    
    this.emit('update', update);
    
    // Also emit the specific event type
    this.emit(eventType, data || {});
  }

  /**
   * Main agent execution loop
   */
  async run() {
    try {
      // Ensure screenshot directory exists
      await mkdir(this.screenshotDir, { recursive: true });
      
      // Initialize browser
      this.sendUpdate('initializing', { message: 'Starting browser...' });
      
      const headless = this.options.headless !== undefined ? this.options.headless : false;
      this.browser = new BrowserController({
        userId: this.userId,
        headless,
        debug: true
      });
      
      await this.browser.start();
      
      this.sendUpdate('browser_started', {
        message: 'Browser started successfully'
      });
      
      // Start AI loop
      this.status = 'running';
      
      // Initial navigation if needed
      const currentUrl = this.browser.getCurrentUrl();
      if (!currentUrl.includes('http')) {
        await this.browser.goto('https://www.google.com');
      }
      
      let step = 0;
      let finalResult = null;
      
      while (step < this.maxSteps) {
        step++;
        
        // 1. Gather State
        const url = this.browser.getCurrentUrl();
        
        // Send URL update
        this.sendUpdate('current_url', { url });
        
        // Save screenshot to file and send URL
        try {
          const screenData = await this.browser.screenshot(this.screenshotPath);
          if (screenData.success) {
            // Send screenshot URL (relative to public directory)
            const screenshotUrl = `/screenshots/${this.sessionId}.png?t=${Date.now()}`;
            this.sendUpdate('browser_screenshot', { screenshotUrl });
          }
        } catch (error) {
          console.warn(`⚠️ Screenshot failed: ${error.message}`);
        }

        const pageText = await this.browser.getText();
        const domStructure = await this.browser.getDomStructure();
        
        const context = {
          goal: this.goal,
          url,
          page_text: pageText,
          dom_structure: domStructure,
          action_history: this.actionHistory
        };
        
        // 2. Decide (AI)
        this.sendUpdate('thinking', { message: 'Analyzing page...' });
        const decision = await this.gemini.decideNextAction(context);
        
        const thought = decision.thought;
        const action = decision.action;
        
        this.sendUpdate('thought', { thought });
        
        // 3. Act
        if (action.type === 'finish') {
          finalResult = action.data?.message || 'Task completed';
          break;
        }
        
        // Check if same action is being repeated (infinite loop detection)
        if (this.actionHistory.length >= 3) {
          const recentActions = this.actionHistory.slice(-3).map(h => h.action);
          const currentActionKey = `${action.type}:${action.data?.selector || ''}:${action.data?.value || ''}`;
          
          // Count identical recent actions
          const identicalCount = recentActions.filter(a => 
            `${a.type}:${a.data?.selector || ''}:${a.data?.value || ''}` === currentActionKey
          ).length;
          
          if (identicalCount >= 2) {
            console.log(`⚠️  Loop detected: Same action repeated ${identicalCount} times. Trying alternative...`);
            this.sendUpdate('warning', { message: 'Loop detected, trying alternative approach' });
            // Force a different action by adding context
            context.loop_detected = true;
            const newDecision = await this.gemini.decideNextAction(context);
            Object.assign(action, newDecision.action);
          }
        }
        
        const result = await this.executeAction(action);
        
        // 4. Update History
        this.actionHistory.push({
          action,
          result,
          thought
        });
        
        // Brief pause
        await new Promise(resolve => setTimeout(resolve, 1000));
      }
      
      // Complete
      this.status = 'completed';
      this.sendUpdate('task_completed', {
        message: 'Task completed',
        result: finalResult
      });
      
      return {
        success: true,
        result: finalResult
      };
      
    } catch (error) {
      this.status = 'error';
      const errorMsg = error.message;
      this.sendUpdate('error', {
        message: errorMsg,
        error: errorMsg
      });
      return {
        success: false,
        error: errorMsg
      };
      
    } finally {
      if (this.browser) {
        await new Promise(resolve => setTimeout(resolve, 2000));
        await this.browser.close();
      }
    }
  }

  /**
   * Execute a single browser action
   */
  async executeAction(action) {
    const actionType = action.type;
    const data = action.data || {};
    let result = null;
    
    this.sendUpdate('action_executing', {
      action: actionType,
      data
    });
    
    try {
      switch (actionType) {
        case 'goto':
          result = await this.browser.goto(data.url);
          break;
          
        case 'click':
          result = await this.browser.click(data.selector);
          
          // If click failed and selector contains text, try clickByText fallback
          if (!result.success && data.selector) {
            const textMatch = data.selector.match(/\[text=['"]([^'"]*)['"]\]/);
            if (textMatch) {
              const textToFind = textMatch[1];
              this.sendUpdate('action_retry', {
                message: `Retrying click with text search: "${textToFind}"`,
                action: 'clickByText'
              });
              result = await this.browser.clickByText(textToFind);
            }
          }
          break;
          
        case 'fill':
          result = await this.browser.fill(data.selector, data.value);
          break;
          
        case 'scrape':
          // Generic extraction logic
          const content = await this.browser.getText();
          result = { content: content.substring(0, 5000) };
          break;
          
        case 'research_and_synthesize':
          const query = data.query || this.goal;
          // Perform google search
          await this.browser.goto('https://www.google.com');
          await this.browser.fill('textarea[name="q"]', query);
          await this.browser.executeScript(() => {
            document.querySelector('textarea[name="q"]').form.submit();
          });
          await new Promise(resolve => setTimeout(resolve, 3000));
          
          // Extract results
          const pageText = await this.browser.getText();
          const synthesized = await this.gemini.synthesizeResearch([{
            title: 'Search Results',
            url: this.browser.getCurrentUrl(),
            content: pageText
          }]);
          result = { synthesis: synthesized };
          
          // Auto-finish if research done
          this.sendUpdate('research_complete', { result: synthesized });
          break;
          
        case 'send_gmail':
          // Dedicated Gmail email sending action
          result = await this.sendGmailEmail(data);
          break;
          
        case 'auto_login':
          // Use credentials data if available
          const domain = data.domain || this.browser.getCurrentUrl();
          result = await this.autoLogin(domain);
          break;
          
        case 'wait':
          await new Promise(resolve => setTimeout(resolve, parseInt(data.ms || 2000)));
          result = { status: 'waited' };
          break;
          
        default:
          result = { error: `Unknown action: ${actionType}` };
      }
      
    } catch (error) {
      result = { success: false, error: error.message };
    }
    
    this.sendUpdate('action_complete', {
      action: actionType,
      result
    });
    
    return result;
  }

  /**
   * Auto-login functionality
   */
  async autoLogin(domainOrUrl) {
    try {
      // Extract domain from URL
      let domain;
      try {
        const urlObj = new URL(domainOrUrl.startsWith('http') ? domainOrUrl : `https://${domainOrUrl}`);
        domain = urlObj.hostname.replace('www.', '');
      } catch {
        domain = domainOrUrl.replace('www.', '');
      }
      
      // Find credentials for this domain
      const credentials = this.credentialsData[domain];
      if (!credentials) {
        return { success: false, error: `No credentials found for ${domain}` };
      }
      
      // Try to find and fill login form
      const emailSelectors = [
        'input[type="email"]',
        'input[name="email"]',
        'input[name="username"]',
        'input[id*="email"]',
        'input[id*="username"]'
      ];
      
      const passwordSelectors = [
        'input[type="password"]',
        'input[name="password"]',
        'input[id*="password"]'
      ];
      
      // Fill email
      let emailFilled = false;
      for (const selector of emailSelectors) {
        const result = await this.browser.fill(selector, credentials.email);
        if (result.success) {
          emailFilled = true;
          break;
        }
      }
      
      if (!emailFilled) {
        return { success: false, error: 'Could not find email field' };
      }
      
      // Fill password
      let passwordFilled = false;
      for (const selector of passwordSelectors) {
        const result = await this.browser.fill(selector, credentials.password);
        if (result.success) {
          passwordFilled = true;
          break;
        }
      }
      
      if (!passwordFilled) {
        return { success: false, error: 'Could not find password field' };
      }
      
      // Find and click submit button
      const submitSelectors = [
        'button[type="submit"]',
        'input[type="submit"]',
        'button:has-text("Sign in")',
        'button:has-text("Log in")',
        'button:has-text("Login")'
      ];
      
      for (const selector of submitSelectors) {
        const result = await this.browser.click(selector);
        if (result.success) {
          await new Promise(resolve => setTimeout(resolve, 3000));
          return { success: true, message: 'Login successful' };
        }
      }
      
      return { success: false, error: 'Could not find submit button' };
      
    } catch (error) {
      return { success: false, error: error.message };
    }
  }

  /**
   * Send email via Gmail with robust selector handling
   */
  async sendGmailEmail(data) {
    try {
      const { to, subject, body } = data;
      
      this.sendUpdate('gmail_action', { message: 'Opening Gmail compose...' });
      
      // Navigate to Gmail if not already there
      const currentUrl = this.browser.getCurrentUrl();
      if (!currentUrl.includes('mail.google.com')) {
        await this.browser.goto('https://mail.google.com');
        await this.browser.page.waitForTimeout(3000);
      }
      
      // Click compose button - try multiple methods
      this.sendUpdate('gmail_action', { message: 'Clicking compose button...' });
      
      let composeClicked = false;
      
      // Method 1: Try by aria-label
      try {
        await this.browser.page.click('[aria-label*="Compose"]', { timeout: 5000 });
        composeClicked = true;
      } catch (e1) {
        // Method 2: Try by role and text
        try {
          await this.browser.page.getByRole('button', { name: /compose/i }).click({ timeout: 5000 });
          composeClicked = true;
        } catch (e2) {
          // Method 3: Try common Gmail compose selectors
          const composeSelectors = [
            'div[gh="cm"]',
            '.T-I.T-I-KE.L3',
            'button:has-text("Compose")',
            '[role="button"]:has-text("Compose")'
          ];
          
          for (const selector of composeSelectors) {
            try {
              await this.browser.page.click(selector, { timeout: 3000 });
              composeClicked = true;
              break;
            } catch (e) {
              continue;
            }
          }
        }
      }
      
      if (!composeClicked) {
        // Last resort: Use keyboard shortcut
        this.sendUpdate('gmail_action', { message: 'Using keyboard shortcut (C) for compose...' });
        await this.browser.page.keyboard.press('c');
      }
      
      await this.browser.page.waitForTimeout(2000);
      
      // Fill "To" field
      this.sendUpdate('gmail_action', { message: `Filling recipient: ${to}` });
      
      try {
        // Try multiple "To" field selectors
        const toFilled = await this.browser.page.fill('[aria-label*="To"]', to, { timeout: 5000 })
          .then(() => true)
          .catch(async () => {
            return this.browser.page.fill('input[type="text"][aria-label]', to, { timeout: 3000 })
              .then(() => true)
              .catch(() => false);
          });
        
        if (!toFilled) {
          throw new Error('Could not fill To field');
        }
        
        await this.browser.page.waitForTimeout(1000);
        
        // Press Tab to move to next field
        await this.browser.page.keyboard.press('Tab');
        await this.browser.page.waitForTimeout(500);
        
      } catch (error) {
        this.sendUpdate('gmail_error', { message: `Failed to fill To: ${error.message}` });
        throw error;
      }
      
      // Fill Subject
      this.sendUpdate('gmail_action', { message: `Filling subject: ${subject}` });
      
      try {
        const subjectFilled = await this.browser.page.fill('[aria-label*="Subject"]', subject, { timeout: 5000 })
          .then(() => true)
          .catch(async () => {
            return this.browser.page.fill('input[name="subjectbox"]', subject, { timeout: 3000 })
              .then(() => true)
              .catch(() => false);
          });
        
        if (!subjectFilled) {
          // Try typing in focused field
          await this.browser.page.keyboard.type(subject);
        }
        
        await this.browser.page.waitForTimeout(1000);
        
        // Press Tab to move to body
        await this.browser.page.keyboard.press('Tab');
        await this.browser.page.waitForTimeout(500);
        
      } catch (error) {
        this.sendUpdate('gmail_error', { message: `Failed to fill Subject: ${error.message}` });
        throw error;
      }
      
      // Fill Body
      this.sendUpdate('gmail_action', { message: 'Filling email body...' });
      
      try {
        const bodyFilled = await this.browser.page.fill('[aria-label*="Message Body"]', body, { timeout: 5000 })
          .then(() => true)
          .catch(async () => {
            return this.browser.page.fill('div[role="textbox"]', body, { timeout: 3000 })
              .then(() => true)
              .catch(() => false);
          });
        
        if (!bodyFilled) {
          // Type in focused field (after Tab from subject)
          await this.browser.page.keyboard.type(body);
        }
        
        await this.browser.page.waitForTimeout(1000);
        
      } catch (error) {
        this.sendUpdate('gmail_error', { message: `Failed to fill Body: ${error.message}` });
        throw error;
      }
      
      // Send email
      this.sendUpdate('gmail_action', { message: 'Sending email...' });
      
      let emailSent = false;
      
      // Method 1: Keyboard shortcut (Ctrl+Enter or Cmd+Enter)
      try {
        const isMac = process.platform === 'darwin';
        if (isMac) {
          await this.browser.page.keyboard.press('Meta+Enter');
        } else {
          await this.browser.page.keyboard.press('Control+Enter');
        }
        emailSent = true;
        this.sendUpdate('gmail_action', { message: 'Email sent via keyboard shortcut!' });
      } catch (e) {
        // Method 2: Click send button
        try {
          await this.browser.page.getByRole('button', { name: /send/i }).click({ timeout: 5000 });
          emailSent = true;
        } catch (e2) {
          // Method 3: Try common send button selectors
          const sendSelectors = [
            '[aria-label*="Send"]',
            'button:has-text("Send")',
            'div[role="button"]:has-text("Send")'
          ];
          
          for (const selector of sendSelectors) {
            try {
              await this.browser.page.click(selector, { timeout: 3000 });
              emailSent = true;
              break;
            } catch (e) {
              continue;
            }
          }
        }
      }
      
      if (!emailSent) {
        throw new Error('Could not send email - no send button found');
      }
      
      await this.browser.page.waitForTimeout(2000);
      
      this.sendUpdate('gmail_success', { 
        message: `✅ Email sent successfully to ${to}!`,
        to,
        subject,
        body
      });
      
      return { 
        success: true, 
        message: `Email sent to ${to}`,
        to,
        subject,
        body
      };
      
    } catch (error) {
      this.sendUpdate('gmail_error', { 
        message: `Failed to send email: ${error.message}`,
        error: error.message
      });
      return { 
        success: false, 
        error: `Gmail automation failed: ${error.message}` 
      };
    }
  }
}

export default BrowserAgent;
