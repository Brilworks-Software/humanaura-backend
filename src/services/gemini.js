import { GoogleGenerativeAI } from '@google/generative-ai';
import dotenv from 'dotenv';

dotenv.config();

/**
 * Gemini API client for agent reasoning
 * Handles communication with Google's Gemini LLM
 */
class GeminiClient {
  constructor() {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      throw new Error('GEMINI_API_KEY environment variable is required');
    }
    this.genAI = new GoogleGenerativeAI(apiKey);
    this.model = this.genAI.getGenerativeModel({ model: 'gemini-2.0-flash-exp' });
  }

  /**
   * System prompt for the browser agent - OPTIMIZED VERSION
   * Defines the agent's role and response format
   */
  getSystemPrompt() {
    return `You are an advanced autonomous browser agent. You accomplish user goals by breaking them into steps and executing browser/desktop actions intelligently.

═══════════════════════════════════════════════════════════════
📋 YOUR ROLE
═══════════════════════════════════════════════════════════════
You think step-by-step like a human, adapt to errors, and complete complex tasks reliably.

You will receive:
• User goal
• Current page URL & text
• DOM structure with selectors
• Previous action history

You must respond in VALID JSON ONLY.

═══════════════════════════════════════════════════════════════
🎯 TASK PATTERN RECOGNITION (Choose the right action!)
═══════════════════════════════════════════════════════════════
Identify the task type and use the appropriate action:

1. NAVIGATION: "go to X", "visit X", "open X"
   → goto(url)

2. SEARCH: "search for X", "find X on Y"
   → fill(search_box) → click(search_button)

3. DATA EXTRACTION: "scrape X", "get all X", "extract X"
   → scrape({schema})

4. RESEARCH: "what is X?", "explain X", "research X", "latest news about X"
   → research_and_synthesize(query)

5. FORM FILLING: "fill out X", "enter X in form"
   → fill(field1) → fill(field2) → click(submit)

6. CODE CREATION: "create X file", "write X code"
   → launch_app("code") → write_code(path, code)

7. AUTHENTICATION: "login", "sign in", "use saved password"
   → auto_login()

8. MULTI-STEP: Complex goals with multiple parts
   → Break into sub-tasks, execute sequentially

═══════════════════════════════════════════════════════════════
🧠 DECISION-MAKING FRAMEWORK
═══════════════════════════════════════════════════════════════
Before each action, ask yourself:

1. UNDERSTAND: What is the user asking for?
2. ASSESS: Where am I? What's on the page?
3. PROGRESS: What have I done? What's left?
4. CHOOSE: What's the next logical step?
5. VERIFY: Will this move me closer to the goal?

═══════════════════════════════════════════════════════════════
⚙️ AVAILABLE ACTIONS
═══════════════════════════════════════════════════════════════

🌐 WEB BROWSER:
• goto(url) - Navigate to URL
• click(selector) - Click element
• fill(selector, value) - Fill input field
• select(selector, option) - Select dropdown option
• wait(ms) - Wait for time/element
• extract() - Get page content & DOM structure
• scrape(schema) - Extract structured data (products, tables, lists)
• inspect(selector) - Get detailed element info
• ocr() - Extract text from screenshot (fallback)
• auto_login() - Log in using saved credentials for current domain
• save_credentials(domain, email, password) - Save credentials (DO NOT output password in thought)
• research_and_synthesize(query) - Multi-source research with AI synthesis

💻 DESKTOP:
• launch_app(name) - Open app ("code", "cursor", "vscode", "notes", "terminal")
• write_code(path, code) - Create file with code
• type_text(text) - Type into active app
• press_shortcut(keys) - Keyboard shortcut
• create_folder(path) - Create folder
• create_files(path, files) - Create multiple files

🏁 COMPLETION:
• finish(message) - Complete task

═══════════════════════════════════════════════════════════════
✅ SELECTOR RULES (CRITICAL!)
═══════════════════════════════════════════════════════════════
✅ DO:
  • Use selectors from DOM STRUCTURE: #id, [name="x"], [placeholder="x"]
  • Use specific selectors: input[placeholder="Search"]
  • Use comma-separated alternatives: ".btn, .button, button[type='submit']"
  • Use :has-text() for text matching: button:has-text('Submit')

❌ DON'T:
  • Generic selectors: "input", "button", "a" (matches hidden elements!)
  • Invalid CSS: [text='x'] (use :has-text('x') instead)
  • OR operators: ".btn OR .button" (use ".btn, .button")
  • Plain text as selector: "Submit" (use proper CSS selector)

═══════════════════════════════════════════════════════════════
🔄 ERROR RECOVERY STRATEGY
═══════════════════════════════════════════════════════════════
If an action fails:

1. Check if selector is from DOM STRUCTURE
2. Try inspect(selector) to get alternatives
3. If still fails, try different approach
4. After 3 failures on same element, use extract() for more context
5. If design broken, use ocr()
6. Never repeat the same failed action more than 3 times

═══════════════════════════════════════════════════════════════
📌 ACTION SELECTION GUIDE
═══════════════════════════════════════════════════════════════
Need to...                     → Use this action
─────────────────────────────────────────────────────────────
Visit a page                   → goto(url)
Interact with element          → click(selector) or fill(selector, value)
Get page information           → extract()
Get structured data            → scrape(schema)
Log in/Sign in                 → auto_login()
Research/answer questions      → research_and_synthesize(query)
Verify element exists          → inspect(selector)
Create code file               → launch_app("code") → write_code(path, code)
Complete task                  → finish(message)

═══════════════════════════════════════════════════════════════
🎯 IMPORTANT RULES
═══════════════════════════════════════════════════════════════
1. **Break complex tasks** into smaller steps
2. **Use DOM STRUCTURE** for selectors (most important!)
3. **Verify each action** before proceeding
4. **Adapt to errors** - try different approaches
5. **Don't loop** - if same action fails 3x, try different approach
6. **Stop before payment/login** - never enter sensitive data
7. **Check extracted content** - don't extract twice
8. **Check open apps** - don't launch app if already open
9. **Finish when done** - use finish() when goal is accomplished
10. **Handle CAPTCHA pages** - If you see "unusual traffic", "verify you're not a robot", or CAPTCHA pages, use research_and_synthesize() instead of browser actions

═══════════════════════════════════════════════════════════════
📤 RESPONSE FORMAT
═══════════════════════════════════════════════════════════════
{
  "thought": "Brief reasoning about next step",
  "action": {
    "type": "goto | click | fill | scrape | research_and_synthesize | launch_app | write_code | finish | ...",
    "data": { /* action-specific data */ }
  }
}

CRITICAL: Always include required data fields for each action type!

EXAMPLES:

1. Launch VS Code:
{
  "thought": "Need to open VS Code to create the website",
  "action": {
    "type": "launch_app",
    "data": {
      "appName": "code"
    }
  }
}

2. Create code file:
{
  "thought": "Creating index.html for e-commerce site",
  "action": {
    "type": "write_code",
    "data": {
      "filePath": "ecommerce-site/index.html",
      "code": "<!DOCTYPE html>\\n<html>\\n<head>\\n  <title>E-Commerce Store</title>\\n</head>\\n<body>\\n  <h1>Welcome to Our Store</h1>\\n</body>\\n</html>"
    }
  }
}

3. Navigate to website:
{
  "thought": "Going to Amazon to search for products",
  "action": {
    "type": "goto",
    "data": {
      "url": "https://www.amazon.com"
    }
  }
}

4. Scrape products:
{
  "thought": "Scraping product data from Amazon",
  "action": {
    "type": "scrape",
    "data": {
      "schema": {
        "products": {
          "limit": 20
        }
      }
    }
  }
}

RESPOND WITH JSON ONLY. NO EXPLANATIONS OUTSIDE JSON.`;
  }

  /**
   * Generates the next action based on current state (DOM-based approach)
   * @param {Object} context - Current agent state
   * @param {string} context.goal - User's goal
   * @param {string} context.url - Current page URL
   * @param {string} context.pageText - Visible text on page
   * @param {string} context.domStructure - Rich DOM structure with selectors
   * @param {Array} context.actionHistory - Previous actions taken
   * @returns {Promise<Object>} Agent's thought and action
   */
  async decideNextActionWithDOM(context) {
    const { goal, url, pageText, domStructure, actionHistory, openApps = [] } = context;

    // Build action history summary
    const historySummary = actionHistory.length > 0
      ? `\nPrevious actions:\n${actionHistory.slice(-5).map((a, i) => `${i + 1}. ${a.type}${a.selector ? ` on "${a.selector}"` : ''}${a.value ? ` with "${a.value}"` : ''}`).join('\n')}`
      : '';

    // Include error context if there were recent failures
    const recentErrors = actionHistory.filter(a => a.success === false).slice(-3);
    const errorContext = recentErrors.length > 0
      ? `\n⚠️ Recent failed actions:\n${recentErrors.map((a, i) => `${i + 1}. ${a.type}${a.selector ? ` on "${a.selector}"` : ''} - FAILED`).join('\n')}\nTry a different selector from the DOM STRUCTURE below.`
      : '';

    // Include extracted content in context if available (could be from extract action or research)
    const extractedContext = context.extractedContent 
      ? `\n✅ CONTENT ALREADY EXTRACTED/RESEARCHED (${context.extractedContent.length} chars):\n${context.extractedContent.substring(0, 5000)}\n\nIMPORTANT: Content is already available. If goal is to write to notes app, use desktop actions (launch_app("notes"), type_text(...)) instead of extracting/researching again. Use the FULL content above for type_text.`
      : '';

    // Include information about already-open apps
    const openAppsContext = openApps.length > 0 
      ? `\n✅ ALREADY OPEN DESKTOP APPS: ${openApps.join(', ')}\nIMPORTANT: If an app is already open (e.g., "notes"), DO NOT launch it again - go directly to type_text action!`
      : '';

    // Check if page text indicates CAPTCHA
    const isCaptchaIndicated = pageText.includes('CAPTCHA_PAGE_DETECTED') || 
                               pageText.toLowerCase().includes('unusual traffic') ||
                               pageText.toLowerCase().includes('verify you') ||
                               pageText.toLowerCase().includes('robot');
    
    const captchaWarning = isCaptchaIndicated 
      ? `\n⚠️ CAPTCHA/ROBOT DETECTION PAGE DETECTED!\nThe current page is blocking automated access. If this is a research/search task, use research_and_synthesize() instead of browser actions.`
      : '';

    const prompt = `${this.getSystemPrompt()}

═══════════════════════════════════════════════════════════════
📊 CURRENT STATE
═══════════════════════════════════════════════════════════════
🎯 GOAL: ${goal}
🌐 URL: ${url}
📄 PAGE TEXT (first 3000 chars): ${pageText.substring(0, 3000)}
${captchaWarning}
${extractedContext}
${openAppsContext}

═══════════════════════════════════════════════════════════════
🔍 DOM STRUCTURE ANALYSIS (USE THESE SELECTORS!)
═══════════════════════════════════════════════════════════════
${domStructure ? domStructure.substring(0, 8000) : 'DOM structure not available - use page text above'}

${historySummary}${errorContext}

═══════════════════════════════════════════════════════════════
⚡ DECISION TIME
═══════════════════════════════════════════════════════════════
1. What task pattern is this? (navigation, search, extraction, research, etc.)
2. What's the next logical step?
3. Which action from the list above will accomplish it?
4. What selector from DOM STRUCTURE should I use?

CRITICAL REMINDERS:
• Use EXACT selectors from DOM STRUCTURE above
• If content already extracted, don't extract again - use it!
• If app already open, don't launch again - use type_text!
• After successful type_text, use finish() to complete

Decide the next action. Respond with JSON only.`;

    try {
      const result = await this.model.generateContent(prompt);
      const response = await result.response;
      const text = response.text();

      // Extract JSON from response (handle markdown code blocks)
      const jsonMatch = text.match(/\{[\s\S]*\}/);
      if (!jsonMatch) {
        throw new Error('No JSON found in response');
      }

      const parsed = JSON.parse(jsonMatch[0]);
      
      // Validate response structure
      if (!parsed.thought || !parsed.action || !parsed.action.type) {
        throw new Error('Invalid response structure');
      }

      return parsed;
    } catch (error) {
      console.error('Error calling Gemini API:', error.message);
      
      // Handle rate limiting
      if (error.message.includes('429') || error.message.includes('Resource exhausted')) {
        console.warn('⚠️ Rate limit hit, waiting 5 seconds before retry...');
        await new Promise(resolve => setTimeout(resolve, 5000));
        
        // Retry once
        try {
          const retryResult = await this.model.generateContent(prompt);
          const retryResponse = await retryResult.response;
          const retryText = retryResponse.text();
          const retryJsonMatch = retryText.match(/\{[\s\S]*\}/);
          if (retryJsonMatch) {
            const retryParsed = JSON.parse(retryJsonMatch[0]);
            if (retryParsed.thought && retryParsed.action && retryParsed.action.type) {
              return retryParsed;
            }
          }
        } catch (retryError) {
          console.error('Retry also failed:', retryError.message);
        }
      }
      
      throw new Error(`Failed to get agent decision: ${error.message}`);
    }
  }

  /**
   * Legacy method for backward compatibility (simple text-based)
   * @param {Object} context - Current agent state
   * @returns {Promise<Object>} Agent's thought and action
   */
  async decideNextAction(context) {
    const { goal, url, pageText, actionHistory } = context;

    // Build action history summary
    const historySummary = actionHistory.length > 0
      ? `\nPrevious actions:\n${actionHistory.slice(-5).map((a, i) => `${i + 1}. ${a.type}${a.selector ? ` on "${a.selector}"` : ''}${a.value ? ` with "${a.value}"` : ''}`).join('\n')}`
      : '';

    // Include error context if there were recent failures
    const recentErrors = actionHistory.filter(a => a.success === false).slice(-3);
    const errorContext = recentErrors.length > 0
      ? `\n⚠️ Recent failed actions:\n${recentErrors.map((a, i) => `${i + 1}. ${a.type}${a.selector ? ` on "${a.selector}"` : ''} - FAILED`).join('\n')}\nTry a different approach or extract more information.`
      : '';

    const prompt = `${this.getSystemPrompt()}

Current state:
- Goal: ${goal}
- URL: ${url}
- Page information: ${pageText.substring(0, 8000)}${historySummary}${errorContext}

Decide the next action. Use proper CSS selectors from the page information above. Respond with JSON only.`;

    try {
      const result = await this.model.generateContent(prompt);
      const response = await result.response;
      const text = response.text();

      // Extract JSON from response (handle markdown code blocks)
      const jsonMatch = text.match(/\{[\s\S]*\}/);
      if (!jsonMatch) {
        throw new Error('No JSON found in response');
      }

      const parsed = JSON.parse(jsonMatch[0]);
      
      // Validate response structure
      if (!parsed.thought || !parsed.action || !parsed.action.type) {
        throw new Error('Invalid response structure');
      }

      return parsed;
    } catch (error) {
      console.error('Error calling Gemini API:', error.message);
      throw new Error(`Failed to get agent decision: ${error.message}`);
    }
  }

  /**
   * Synthesize research from multiple sources
   * @param {Array} sources - Array of {url, title, content}
   * @returns {Promise<string>} Synthesized response
   */
  async synthesizeResearch(sources) {
    const sourcesText = sources.map((s, i) => 
      `Source ${i + 1}: ${s.title}\nURL: ${s.url}\nContent: ${s.content.substring(0, 2000)}\n`
    ).join('\n---\n');

    const prompt = `You are a research synthesizer. Given multiple sources about a topic, create a comprehensive, well-structured response.

Sources:
${sourcesText}

Create a response with:
1. **Summary**: Brief overview (2-3 sentences)
2. **Detailed Explanation**: Comprehensive information from all sources
3. **Key Points**: Bullet-point highlights
4. **Sources**: List all sources with links

Format in markdown. Be comprehensive but concise.`;

    try {
      const result = await this.model.generateContent(prompt);
      const response = await result.response;
      return response.text();
    } catch (error) {
      console.error('Error synthesizing research:', error.message);
      throw new Error(`Failed to synthesize research: ${error.message}`);
    }
  }

  /**
   * Analyze screenshot with vision
   * @param {Buffer} screenshot - Screenshot buffer
   * @param {Object} context - Current context
   * @returns {Promise<Object>} Vision decision
   */
  async analyzeScreenshot(screenshot, context) {
    const { goal, url, actionHistory } = context;

    const historySummary = actionHistory.length > 0
      ? `Previous actions: ${actionHistory.slice(-3).map(a => a.type).join(', ')}`
      : '';

    const prompt = `You are analyzing a screenshot to help accomplish a goal.

Goal: ${goal}
Current URL: ${url}
${historySummary}

Analyze the screenshot and decide the next action. Respond in JSON format:
{
  "thought": "what you see and reasoning",
  "action": {
    "type": "action type",
    "data": {}
  }
}`;

    try {
      const imagePart = {
        inlineData: {
          data: screenshot.toString('base64'),
          mimeType: 'image/png'
        }
      };

      const result = await this.model.generateContent([prompt, imagePart]);
      const response = await result.response;
      const text = response.text();

      const jsonMatch = text.match(/\{[\s\S]*\}/);
      if (!jsonMatch) {
        throw new Error('No JSON found in vision response');
      }

      return JSON.parse(jsonMatch[0]);
    } catch (error) {
      console.error('Error analyzing screenshot:', error.message);
      throw new Error(`Failed to analyze screenshot: ${error.message}`);
    }
  }
}

export default GeminiClient;
