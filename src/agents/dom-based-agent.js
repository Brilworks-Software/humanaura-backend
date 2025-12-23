/**
 * DOM-Based Agent (Alternative to Vision)
 * Uses DOM analysis + LLM reasoning instead of screenshots
 * Faster, cheaper, and more accurate than vision
 */
import GeminiClient from '../services/gemini.js';
import BrowserController from '../services/browser.js';

class DOMBasedAgent {
  constructor(updateCallback = null) {
    this.gemini = new GeminiClient();
    this.browser = new BrowserController();
    this.actionHistory = [];
    this.maxIterations = 50;
    this.currentIteration = 0;
    this.updateCallback = updateCallback;
    this.isStopped = false;
    this.status = 'idle';
  }

  /**
   * Main execution loop - DOM-based approach
   */
  async execute(goal) {
    this.status = 'running';
    this.isStopped = false;
    this.currentIteration = 0;
    this.actionHistory = [];

    try {
      await this.browser.launch();

      while (this.currentIteration < this.maxIterations && !this.isStopped) {
        this.currentIteration++;

        // Get DOM structure (not screenshot)
        const url = await this.browser.getCurrentUrl();
        const domInfo = await this.browser.domInspector.getFormattedDOMInfo();
        const pageText = await this.browser.getPageText();

        // Build context with DOM structure
        const context = {
          goal,
          url,
          domStructure: domInfo, // Rich DOM info with selectors
          pageText: pageText.substring(0, 3000),
          actionHistory: this.actionHistory,
        };

        // LLM analyzes DOM and decides action
        const decision = await this.analyzeDOMAndDecide(context);

        if (decision.action.type === 'finish') {
          this.status = 'completed';
          return decision.action.data?.message || 'Task completed';
        }

        // Execute using selectors (not coordinates)
        const result = await this.browser.executeAction(decision.action);
        
        this.actionHistory.push({
          type: decision.action.type,
          selector: decision.action.data?.selector,
          success: !result.includes('Error'),
        });

        await new Promise(resolve => setTimeout(resolve, 500));
      }

      return 'Maximum iterations reached';
    } catch (error) {
      throw error;
    } finally {
      await this.browser.close();
    }
  }

  /**
   * Analyzes DOM structure and decides next action
   */
  async analyzeDOMAndDecide(context) {
    const { goal, url, domStructure, pageText, actionHistory } = context;

    const prompt = `You are a DOM-based browser agent. You analyze HTML structure and interact using CSS selectors.

TASK: ${goal}
CURRENT URL: ${url}

DOM STRUCTURE:
${domStructure}

PAGE TEXT:
${pageText.substring(0, 2000)}

PREVIOUS ACTIONS:
${actionHistory.slice(-5).map(a => `${a.type} on ${a.selector || 'element'}`).join('\n')}

AVAILABLE ACTIONS:
1. goto(url) - Navigate to URL
2. click(selector) - Click element using CSS selector
3. fill(selector, value) - Fill input field
4. wait(ms) - Wait
5. extract() - Get more DOM info
6. finish(message) - Complete task

RULES:
- Use EXACT selectors from DOM STRUCTURE above
- Prefer: id, aria-label, placeholder, or class selectors
- NEVER use plain text as selector
- For search: click search box → type → click search button
- Be precise with selectors

Respond in JSON:
{
  "thought": "What I'll do",
  "action": {
    "type": "goto | click | fill | wait | extract | finish",
    "data": {
      "url": "https://example.com",
      "selector": "input[aria-label='Search']",
      "value": "laptops",
      "milliseconds": 1000
    }
  }
}`;

    try {
      const result = await this.gemini.model.generateContent(prompt);
      const response = await result.response;
      const text = response.text();
      const jsonMatch = text.match(/\{[\s\S]*\}/);
      
      if (!jsonMatch) {
        throw new Error('No JSON found');
      }

      return JSON.parse(jsonMatch[0]);
    } catch (error) {
      throw new Error(`DOM analysis failed: ${error.message}`);
    }
  }
}

export default DOMBasedAgent;

