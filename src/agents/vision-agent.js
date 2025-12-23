/**
 * Vision-Based Agent
 * Uses vision model to see the screen and interact via mouse
 * More human-like approach - no selectors needed
 */
import { GoogleGenerativeAI } from '@google/generative-ai';
import dotenv from 'dotenv';

dotenv.config();

class VisionAgent {
  constructor() {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      throw new Error('GEMINI_API_KEY environment variable is required');
    }
    this.genAI = new GoogleGenerativeAI(apiKey);
    // Use Gemini 1.5 Pro for vision (supports vision API)
    // Note: If this model is not available, try 'gemini-pro-vision' or 'gemini-1.5-flash'
    this.model = this.genAI.getGenerativeModel({ 
      model: 'gemini-2.0-flash' // Supports vision - if not available, change to 'gemini-pro-vision'
    });
  }

  /**
   * Captures screenshot and gets vision-based action
   * @param {Object} context - Current context
   * @param {Buffer} screenshot - Screenshot image buffer
   * @returns {Promise<Object>} Action to take
   */
  async decideActionFromScreenshot(context, screenshot) {
    const { goal, url, actionHistory } = context;

    // Build action history summary
    const historySummary = actionHistory.length > 0
      ? `\nPrevious actions:\n${actionHistory.slice(-5).map((a, i) => `${i + 1}. ${a.type}${a.coordinates ? ` at (${a.coordinates.x}, ${a.coordinates.y})` : ''}`).join('\n')}`
      : '';

    const prompt = `You are a vision-based browser agent. You can see the screen and interact with it using mouse clicks.

Your task: ${goal}
Current URL: ${url}
${historySummary}

You can see the current screen. Analyze it and decide what to do next.

Available actions:
1. click(x, y) - Click at screen coordinates (x, y)
2. type(text) - Type text at current cursor position
3. scroll(direction) - Scroll up/down/left/right
4. wait(ms) - Wait for specified milliseconds
5. finish(message) - Task completed

Rules:
- Look at the screen carefully
- Click on buttons, links, or input fields you can see
- For text input, click on the field first, then type
- Be precise with coordinates
- If you see a form, fill it step by step
- Stop before payment or login screens
- Behave like a human would

Respond in JSON format:
{
  "thought": "What I see and what I'll do",
  "action": {
    "type": "click | type | scroll | wait | finish",
    "data": {
      "x": 100,  // for click
      "y": 200,  // for click
      "text": "search term",  // for type
      "direction": "down",  // for scroll
      "milliseconds": 1000  // for wait
    }
  }
}`;

    try {
      // Convert screenshot buffer to base64
      const base64Image = screenshot.toString('base64');
      
      // Use vision model with proper format for Gemini API
      // Format: array with text and image parts
      const result = await this.model.generateContent([
        {
          text: prompt
        },
        {
          inlineData: {
            data: base64Image,
            mimeType: 'image/png'
          }
        }
      ]);

      const response = await result.response;
      const text = response.text();

      // Extract JSON from response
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
      console.error('Error calling Vision API:', error.message);
      throw new Error(`Failed to get vision decision: ${error.message}`);
    }
  }

  /**
   * Gets system prompt for vision mode
   */
  getVisionPrompt() {
    return `You are a vision-based browser automation agent. You see screenshots and interact via mouse clicks.

You can:
- See the entire screen
- Click anywhere on the screen
- Type text
- Scroll the page
- Make decisions based on what you see

Always respond in JSON format with thought and action.`;
  }
}

export default VisionAgent;

