/**
 * OpenAI Vision Provider (Alternative to Gemini)
 * Uses GPT-4 Vision for screen understanding
 */
import OpenAI from 'openai';
import dotenv from 'dotenv';

dotenv.config();

class OpenAIVisionProvider {
  constructor() {
    const apiKey = process.env.OPENAI_API_KEY;
    if (!apiKey) {
      throw new Error('OPENAI_API_KEY environment variable is required');
    }
    this.client = new OpenAI({ apiKey });
    this.model = 'gpt-4o'; // or 'gpt-4-vision-preview'
  }

  /**
   * Analyze screenshot and get action
   */
  async seeAndDecide(context, screenshot) {
    const { goal, url, actionHistory } = context;

    const historySummary = actionHistory.length > 0
      ? `\nPrevious actions:\n${actionHistory.slice(-5).map((a, i) => 
          `${i + 1}. ${a.type}${a.coordinates ? ` at (${a.coordinates.x}, ${a.coordinates.y})` : ''}`
        ).join('\n')}`
      : '';

    const prompt = `You are an AI agent's eye. Analyze the screenshot and decide the next action.

TASK: ${goal}
CURRENT URL: ${url}
${historySummary}

ANALYZE THE SCREEN:
- Identify interactive elements (buttons, inputs, links)
- Find EXACT pixel coordinates (x, y) for the CENTER of elements
- Be VERY precise with coordinates

AVAILABLE ACTIONS:
1. goto(url) - Navigate to URL
2. click(x, y) - Click at coordinates (use CENTER of element)
3. type(text) - Type text (after clicking input)
4. scroll(direction, amount) - Scroll page
5. wait(ms) - Wait
6. finish(message) - Complete task

CRITICAL SEQUENCE:
1. Click search box CENTER
2. Wait 500ms
3. Type search term
4. Click search button CENTER

Respond in JSON:
{
  "thought": "What I see and what I'll do",
  "action": {
    "type": "goto | click | type | scroll | wait | finish",
    "data": {
      "url": "https://example.com",
      "x": 100,
      "y": 200,
      "text": "search term",
      "direction": "down",
      "amount": 300,
      "milliseconds": 1000
    }
  }
}`;

    try {
      // Convert screenshot to base64
      const base64Image = screenshot.toString('base64');
      
      const response = await this.client.chat.completions.create({
        model: this.model,
        messages: [
          {
            role: 'user',
            content: [
              { type: 'text', text: prompt },
              {
                type: 'image_url',
                image_url: {
                  url: `data:image/png;base64,${base64Image}`
                }
              }
            ]
          }
        ],
        max_tokens: 500,
        response_format: { type: 'json_object' }
      });

      const text = response.choices[0].message.content;
      const parsed = JSON.parse(text);
      
      if (!parsed.thought || !parsed.action || !parsed.action.type) {
        throw new Error('Invalid response structure');
      }

      return parsed;
    } catch (error) {
      console.error('OpenAI Vision API Error:', error.message);
      throw new Error(`OpenAI Vision failed: ${error.message}`);
    }
  }
}

export default OpenAIVisionProvider;

