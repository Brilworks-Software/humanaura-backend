import { Ollama } from 'ollama';

class OllamaVisionProvider {
  constructor(model = 'llava') {
    this.ollama = new Ollama({ host: 'http://localhost:11434' });
    this.model = model;
  }

  async seeAndDecide(context, screenshotBuffer) {
    const base64Image = screenshotBuffer.toString('base64');
    
    const prompt = `You are a browser automation agent. Analyze this screenshot and decide the next action.

Current Goal: ${context.goal}
Current URL: ${context.currentUrl || 'unknown'}
Iteration: ${context.iteration || 1}

Based on the screenshot, provide:
1. What you see on the screen
2. The next action to take (goto, click, type, scroll, or finish)
3. Specific coordinates or data needed

Respond in JSON format:
{
  "thought": "what you observe",
  "action": "action_type",
  "data": { "x": 100, "y": 200 } or { "url": "..." } or { "text": "..." }
}`;

    const response = await this.ollama.generate({
      model: this.model,
      prompt: prompt,
      images: [base64Image],
      stream: false
    });

    try {
      const decision = JSON.parse(response.response);
      return decision;
    } catch (e) {
      return {
        thought: response.response,
        action: 'wait',
        data: { milliseconds: 1000 }
      };
    }
  }

  async describeScreen(screenshotBuffer) {
    const base64Image = screenshotBuffer.toString('base64');
    
    const response = await this.ollama.generate({
      model: this.model,
      prompt: 'Describe what you see in this screenshot in detail.',
      images: [base64Image],
      stream: false
    });

    return response.response;
  }

  async findElement(screenshotBuffer, description) {
    const base64Image = screenshotBuffer.toString('base64');
    
    const prompt = `Find the element "${description}" in this screenshot. 
Provide the approximate center coordinates as JSON: {"x": 100, "y": 200, "found": true}
If not found, return {"found": false}`;

    const response = await this.ollama.generate({
      model: this.model,
      prompt: prompt,
      images: [base64Image],
      stream: false
    });

    try {
      return JSON.parse(response.response);
    } catch (e) {
      return { found: false };
    }
  }
}

export default OllamaVisionProvider;
