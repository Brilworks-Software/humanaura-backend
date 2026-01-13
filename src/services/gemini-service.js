import { GoogleGenerativeAI } from '@google/generative-ai';

/**
 * Gemini API client for agent reasoning using Google's Generative AI.
 * Handles decision making, research synthesis, and vision analysis.
 */
class GeminiService {
  constructor() {
    this.apiKey = process.env.GEMINI_API_KEY;
    if (!this.apiKey) {
      throw new Error('GEMINI_API_KEY environment variable is required');
    }
    
    this.genAI = new GoogleGenerativeAI(this.apiKey);
    
    // Primary model with fallback options
    this.models = [
      'gemini-2.0-flash-exp',      // Primary (10 req/min limit)
      'gemini-2.5-flash',           // Fallback 1 (higher quota)
      'gemini-1.5-flash',           // Fallback 2 (stable)
      'gemini-1.5-pro'              // Fallback 3 (most stable)
    ];
    this.currentModelIndex = 0;
    this.model = this.genAI.getGenerativeModel({ model: this.models[0] });
    this.rateLimitHitCount = 0;
  }
  
  /**
   * Switch to next available model when rate limit is hit
   */
  switchToFallbackModel() {
    if (this.currentModelIndex < this.models.length - 1) {
      this.currentModelIndex++;
      const newModel = this.models[this.currentModelIndex];
      console.log(`\n⚠️  Rate limit hit! Switching to fallback model: ${newModel}\n`);
      this.model = this.genAI.getGenerativeModel({ model: newModel });
      this.rateLimitHitCount++;
      return true;
    } else {
      console.log('\n❌ All models exhausted. No more fallbacks available.\n');
      return false;
    }
  }
  
  /**
   * Reset to primary model after successful request
   */
  resetToPrimaryModel() {
    if (this.currentModelIndex > 0) {
      this.currentModelIndex = 0;
      this.model = this.genAI.getGenerativeModel({ model: this.models[0] });
      console.log(`\n✅ Resetting to primary model: ${this.models[0]}\n`);
    }
  }

  /**
   * System prompt for the browser agent.
   * Defines the agent's role, available actions, and response format.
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

5. GMAIL EMAIL: "send email", "email X", "compose email to X"
   → send_gmail({to, subject, body})

6. FORM FILLING: "fill out X", "enter X in form"
   → fill(field1) → fill(field2) → click(submit)

7. CODE CREATION: "create X file", "write X code"
   → launch_app("code") → write_code(path, code)

8. AUTHENTICATION: "login", "sign in", "use saved password"
   → auto_login()

9. MULTI-STEP: Complex goals with multiple parts
   → Break into sub-tasks, execute sequentially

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
• auto_login() - Log in using saved credentials for current domain
• save_credentials(domain, email, password) - Save credentials
• research_and_synthesize(query) - Multi-source research with AI synthesis

� GMAIL ACTIONS:
• send_gmail({to, subject, body}) - Send email via Gmail (RECOMMENDED for email tasks)
  Example: send_gmail({to: "user@example.com", subject: "Hello", body: "Message here"})
  This handles compose, filling fields, and sending automatically!

�💻 DESKTOP:
• launch_app(name) - Open app ("code", "cursor", "vscode", "notes", "terminal")
• write_code(path, code) - Create file with code
• type_text(text) - Type into active app
• create_folder(path) - Create folder

🏁 COMPLETION:
• finish(message) - Complete task

═══════════════════════════════════════════════════════════════
✅ SELECTOR RULES (CRITICAL!)
═══════════════════════════════════════════════════════════════
✅ DO:
  • Use selectors from DOM STRUCTURE: #id, [name="x"], [placeholder="x"]
  • Use specific selectors: input[placeholder="Search"]
  • Use comma-separated alternatives: ".btn, .button, button[type='submit']"

❌ DON'T:
  • Generic selectors: "input", "button", "a"
  • Invalid CSS: [text='x']
  • Plain text as selector: "Submit"

═══════════════════════════════════════════════════════════════
📤 RESPONSE FORMAT
═══════════════════════════════════════════════════════════════
{
  "thought": "Brief reasoning about next step",
  "action": {
    "type": "goto | click | fill | scrape | research_and_synthesize | finish | ...",
    "data": { /* action-specific data */ }
  }
}

RESPOND WITH JSON ONLY. NO EXPLANATIONS OUTSIDE JSON.`;
  }

  /**
   * Decide the next action based on current context.
   */
  async decideNextAction(context) {
    const { goal, url, page_text = '', dom_structure = 'Not available', action_history = [] } = context;
    
    // Build history summary
    let historySummary = '';
    if (action_history.length > 0) {
      const summaryLines = [];
      const recentActions = action_history.slice(-5);
      
      for (let i = 0; i < recentActions.length; i++) {
        const a = recentActions[i];
        const actionType = a.action?.type;
        const resultData = a.result || {};
        
        // Default status
        let status = resultData.status || 'done';
        
        // Special handling for research/extraction
        if (actionType === 'research_and_synthesize' && resultData.synthesis) {
          const preview = resultData.synthesis.substring(0, 200);
          status = `Result: ${preview}...`;
        } else if (actionType === 'scrape' && resultData.content) {
          const preview = resultData.content.substring(0, 100);
          status = `Extracted: ${preview}...`;
        } else if (resultData.error) {
          status = `FAILED: ${resultData.error}`;
        }
        
        summaryLines.push(`${i + 1}. ${actionType} - ${status}`);
      }
      
      historySummary = '\nPrevious actions:\n' + summaryLines.join('\n');
    }
    
    // Error context
    const recentErrors = action_history.filter(a => a.result?.success === false).slice(-3);
    let errorContext = '';
    if (recentErrors.length > 0) {
      errorContext = '\n⚠️ Recent failed actions:\n' + recentErrors.map(a => 
        `${a.action?.type} - FAILED: ${a.result?.error}`
      ).join('\n');
    }

    const prompt = `${this.getSystemPrompt()}

═══════════════════════════════════════════════════════════════
📊 CURRENT STATE
═══════════════════════════════════════════════════════════════
🎯 GOAL: ${goal}
🌐 URL: ${url}

📄 PAGE TEXT (first 3000 chars):
${page_text.substring(0, 3000)}

🔍 DOM STRUCTURE (USE THESE SELECTORS!):
${JSON.stringify(dom_structure).substring(0, 8000)}

${historySummary}
${errorContext}

═══════════════════════════════════════════════════════════════
⚡ DECISION TIME
═══════════════════════════════════════════════════════════════
Decide the next action. Respond with JSON only.`;

    return await this._generateJson(prompt);
  }

  /**
   * Synthesize research from multiple sources with retry logic.
   */
  async synthesizeResearch(sources, retryCount = 0) {
    const maxRetries = 3;
    
    const sourcesText = sources.map((s, i) => 
      `Source ${i + 1}: ${s.title}\nURL: ${s.url}\nContent: ${(s.content || '').substring(0, 2000)}`
    ).join('\n---\n');
    
    const prompt = `You are a research synthesizer. Given multiple sources, create a comprehensive response.

Sources:
${sourcesText}

Create a response with:
1. **Summary**: Brief overview (2-3 sentences)
2. **Detailed Explanation**: Comprehensive info
3. **Key Points**: Bullet points
4. **Sources**: List with links

Format in markdown. Be comprehensive but concise.`;

    try {
      const result = await this.model.generateContent(prompt);
      const response = await result.response;
      
      // Reset to primary model after successful request
      if (this.currentModelIndex > 0 && this.rateLimitHitCount > 0) {
        if (Math.random() > 0.9) {
          this.resetToPrimaryModel();
        }
      }
      
      return response.text();
    } catch (error) {
      const isRateLimitError = error.message.includes('429') || 
                              error.message.includes('Too Many Requests') ||
                              error.message.includes('quota');
      
      if (isRateLimitError) {
        console.error(`\n⚠️  Rate Limit Error (${this.models[this.currentModelIndex]}): ${error.message}\n`);
        
        // Try switching to fallback model
        if (this.switchToFallbackModel()) {
          console.log(`🔄 Retrying synthesis with fallback model: ${this.models[this.currentModelIndex]}\n`);
          await new Promise(resolve => setTimeout(resolve, 2000));
          return this.synthesizeResearch(sources, retryCount);
        }
        
        // Wait and retry with exponential backoff
        if (retryCount < maxRetries) {
          const waitTime = Math.min(30000, 5000 * Math.pow(2, retryCount));
          console.log(`⏳ All models rate limited. Waiting ${waitTime/1000}s before retry ${retryCount + 1}/${maxRetries}...\n`);
          await new Promise(resolve => setTimeout(resolve, waitTime));
          return this.synthesizeResearch(sources, retryCount + 1);
        }
      }
      
      return `Error synthesizing research: ${error.message}. Rate limit exceeded on all available models.`;
    }
  }

  /**
   * Helper to generate and parse JSON response with retry and fallback logic.
   */
  async _generateJson(prompt, retryCount = 0) {
    const maxRetries = 3;
    
    try {
      const result = await this.model.generateContent(prompt);
      const response = await result.response;
      const text = response.text();
      
      // Reset to primary model after successful request
      if (this.currentModelIndex > 0 && this.rateLimitHitCount > 0) {
        // Reset after 10 successful requests
        if (Math.random() > 0.9) {
          this.resetToPrimaryModel();
        }
      }
      
      // Extract JSON
      const jsonMatch = text.match(/\{[\s\S]*\}/);
      if (!jsonMatch) {
        throw new Error('No JSON found in response');
      }

      const rawJson = jsonMatch[0];

      // Sanitize stray backslashes/control chars that break JSON.parse (e.g., "Bad escaped character")
      const sanitizedJson = rawJson
        .replace(/\\(?!["\\\/bfnrtu])/g, '\\\\') // escape lone backslashes
        .replace(/[\u0000-\u001f]/g, ''); // strip control chars

      try {
        return JSON.parse(sanitizedJson);
      } catch (parseErr) {
        console.error('❌ Gemini JSON parse failed, returning safe fallback:', parseErr.message);
        throw parseErr;
      }
      
    } catch (error) {
      const isRateLimitError = error.message.includes('429') || 
                              error.message.includes('Too Many Requests') ||
                              error.message.includes('quota');
      
      if (isRateLimitError) {
        console.error(`\n⚠️  Rate Limit Error (${this.models[this.currentModelIndex]}): ${error.message}\n`);
        
        // Try switching to fallback model
        if (this.switchToFallbackModel()) {
          console.log(`🔄 Retrying with fallback model: ${this.models[this.currentModelIndex]}\n`);
          // Wait 2 seconds before retrying with new model
          await new Promise(resolve => setTimeout(resolve, 2000));
          return this._generateJson(prompt, retryCount);
        }
        
        // If all models exhausted, wait and retry with exponential backoff
        if (retryCount < maxRetries) {
          const waitTime = Math.min(30000, 5000 * Math.pow(2, retryCount)); // 5s, 10s, 20s, max 30s
          console.log(`⏳ All models rate limited. Waiting ${waitTime/1000}s before retry ${retryCount + 1}/${maxRetries}...\n`);
          await new Promise(resolve => setTimeout(resolve, waitTime));
          return this._generateJson(prompt, retryCount + 1);
        }
      }
      
      // Other errors or max retries exceeded
      console.error(`❌ Gemini Error: ${error.message}`);
      console.log(`📊 Current model: ${this.models[this.currentModelIndex]}, Retry: ${retryCount}/${maxRetries}\n`);
      
      // Return safe fallback action
      return {
        thought: `AI service unavailable (rate limit/error). Extracting page content as fallback.`,
        action: {
          type: 'extract',
          data: {}
        }
      };
    }
  }
}

export default GeminiService;
