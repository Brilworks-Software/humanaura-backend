/**
 * Vision Provider - Agent's Eye
 * Supports multiple vision providers for automatic screen understanding
 */
import { GoogleGenerativeAI } from '@google/generative-ai';
import dotenv from 'dotenv';

dotenv.config();

class VisionProvider {
  constructor(provider = 'auto') {
    this.provider = provider;
    this.genAI = null;
    this.model = null;
    this.initializeProvider();
  }

  /**
   * Initialize the vision provider
   */
  initializeProvider() {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      throw new Error('GEMINI_API_KEY environment variable is required');
    }

    this.genAI = new GoogleGenerativeAI(apiKey);
    
    // Try to use the best available model
    const models = [
      'gemini-2.0-flash',
      'gemini-1.5-pro',
      'gemini-1.5-flash',
      'gemini-pro-vision'
    ];

    // Use the first available model
    for (const modelName of models) {
      try {
        this.model = this.genAI.getGenerativeModel({ model: modelName });
        console.log(`✓ Vision provider initialized with: ${modelName}`);
        break;
      } catch (e) {
        console.warn(`⚠️  Model ${modelName} not available, trying next...`);
      }
    }

    if (!this.model) {
      // Fallback to default
      this.model = this.genAI.getGenerativeModel({ model: 'gemini-2.0-flash' });
    }
  }

  /**
   * Analyze screenshot and get action
   * This is the agent's "eye" - it sees everything
   */
  async seeAndDecide(context, screenshot) {
    const { goal, url, actionHistory } = context;

    // Build context
    const historySummary = actionHistory.length > 0
      ? `\nPrevious actions:\n${actionHistory.slice(-5).map((a, i) => 
          `${i + 1}. ${a.type}${a.coordinates ? ` at (${a.coordinates.x}, ${a.coordinates.y})` : ''}`
        ).join('\n')}`
      : '';

    const prompt = `You are an AI agent's eye. You can see the entire screen and understand what's happening.

TASK: ${goal}
CURRENT URL: ${url}
${historySummary}

ANALYZE THE SCREEN CAREFULLY:
- Look at the ENTIRE screen, not just the center
- Identify EXACT pixel coordinates of interactive elements
- For search boxes: Find the CENTER of the input field (not the edge)
- For buttons: Find the CENTER of the button
- Be VERY precise with coordinates - accuracy is critical
- What do you see? (buttons, forms, text, images, their locations)
- What is the user trying to accomplish?
- What should be clicked or interacted with next?

AVAILABLE ACTIONS:
1. goto(url) - Navigate to a URL (USE THIS FIRST if page is blank!)
2. click(x, y) - Click at pixel coordinates (USE THIS BEFORE TYPING!)
3. type(text) - Type text (ONLY after clicking the input field!)
4. scroll(direction, amount) - Scroll page
5. wait(ms) - Wait for page to load
6. finish(message) - Task complete

CRITICAL SEQUENCE FOR SEARCHING:
Step 1: Click on the search box/input field (use click action with coordinates)
Step 2: Wait a moment (use wait action, 500ms)
Step 3: Type the search term (use type action)
Step 4: Click the search button (use click action with coordinates)

IMPORTANT:
- If the screen is blank, use "goto" action to navigate to a website FIRST
- NEVER type without clicking the input field first!
- ALWAYS click the search button after typing!
- Look at the screen - identify where the search box and button are located

CRITICAL RULES:
- ALWAYS click on an input field FIRST before typing
- NEVER just type - you must click the search box/input field first to focus it
- After typing, you MUST click the search button/submit button
- Sequence for search: 1) Click search box CENTER → 2) Wait 500ms → 3) Type text → 4) Click search button CENTER
- Be EXTREMELY precise with coordinates (x, y) - use the CENTER of elements, not edges
- Look at the FULL screen to find exact pixel coordinates
- For input fields: Click the CENTER of the visible input box
- For buttons: Click the CENTER of the button text/icon
- Coordinates must be accurate - double-check before responding
- Stop before payment/login screens
- Act like a human would - humans click the center of elements!

RESPOND IN JSON:
{
  "thought": "What I see and what I'll do",
  "action": {
    "type": "goto | click | type | scroll | wait | finish",
    "data": {
      "url": "https://example.com",  // for goto
      "x": 100,  // for click
      "y": 200,  // for click
      "text": "search term",  // for type
      "direction": "down",  // for scroll
      "amount": 300,  // for scroll
      "milliseconds": 1000  // for wait
    }
  }
}`;

    try {
      // Convert screenshot to base64
      const base64Image = screenshot.toString('base64');
      
      // Call vision API
      const result = await this.model.generateContent([
        { text: prompt },
        {
          inlineData: {
            data: base64Image,
            mimeType: 'image/png'
          }
        }
      ]);

      const response = await result.response;
      const text = response.text();

      // Extract JSON
      const jsonMatch = text.match(/\{[\s\S]*\}/);
      if (!jsonMatch) {
        throw new Error('No JSON found in vision response');
      }

      const parsed = JSON.parse(jsonMatch[0]);
      
      // Validate
      if (!parsed.thought || !parsed.action || !parsed.action.type) {
        throw new Error('Invalid vision response structure');
      }

      return parsed;
    } catch (error) {
      console.error('Vision API Error:', error.message);
      throw new Error(`Vision failed: ${error.message}`);
    }
  }

  /**
   * Quick analysis - just describe what's on screen
   */
  async describeScreen(screenshot) {
    const prompt = `Describe what you see on this screen. Be specific about:
- Buttons and their locations
- Input fields
- Text content
- Navigation elements
- Any interactive elements`;

    try {
      const base64Image = screenshot.toString('base64');
      const result = await this.model.generateContent([
        { text: prompt },
        {
          inlineData: {
            data: base64Image,
            mimeType: 'image/png'
          }
        }
      ]);

      const response = await result.response;
      return response.text();
    } catch (error) {
      return `Error describing screen: ${error.message}`;
    }
  }

  /**
   * Find element on screen by description
   */
  async findElement(screenshot, description) {
    const prompt = `Find the "${description}" element on this screen. 
Return the approximate pixel coordinates (x, y) where it's located.
If found, respond: {"found": true, "x": 100, "y": 200}
If not found, respond: {"found": false}`;

    try {
      const base64Image = screenshot.toString('base64');
      const result = await this.model.generateContent([
        { text: prompt },
        {
          inlineData: {
            data: base64Image,
            mimeType: 'image/png'
          }
        }
      ]);

      const response = await result.response;
      const text = response.text();
      const jsonMatch = text.match(/\{[\s\S]*\}/);
      
      if (jsonMatch) {
        return JSON.parse(jsonMatch[0]);
      }
      
      return { found: false };
    } catch (error) {
      return { found: false, error: error.message };
    }
  }
}

export default VisionProvider;

