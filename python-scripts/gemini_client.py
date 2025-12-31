import os
import sys
import json
import time
import google.generativeai as genai
from dotenv import load_dotenv

# Load environment variables
load_dotenv()

class GeminiClient:
    """
    Gemini API client for agent reasoning using Google's Generative AI.
    Handles decision making, research synthesis, and vision analysis.
    """
    
    def __init__(self):
        self.api_key = os.getenv('GEMINI_API_KEY')
        if not self.api_key:
            raise ValueError('GEMINI_API_KEY environment variable is required')
            
        genai.configure(api_key=self.api_key)
        self.model = genai.GenerativeModel('gemini-2.0-flash')
        
    def get_system_prompt(self):
        """
        System prompt for the browser agent.
        Defines the agent's role, available actions, and response format.
        """
        return """You are an advanced autonomous browser agent. You accomplish user goals by breaking them into steps and executing browser/desktop actions intelligently.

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

💻 DESKTOP:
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

RESPOND WITH JSON ONLY. NO EXPLANATIONS OUTSIDE JSON."""

    def decide_next_action(self, context):
        """
        Decide the next action based on current context.
        """
        goal = context.get('goal')
        url = context.get('url')
        page_text = context.get('page_text', '')
        dom_structure = context.get('dom_structure', 'Not available')
        action_history = context.get('action_history', [])
        
        # Build history summary
        history_summary = ""
        if action_history:
            summary_lines = []
            for i, a in enumerate(action_history[-5:]):
                action_type = a.get('action', {}).get('type')
                result_data = a.get('result', {})
                
                # Default status
                status = result_data.get('status', 'done')
                
                # Special handling for research/extraction
                if action_type == 'research_and_synthesize' and 'synthesis' in result_data:
                    preview = result_data['synthesis'][:200]
                    status = f"Result: {preview}..."
                elif action_type == 'scrape' and 'content' in result_data:
                    preview = result_data['content'][:100]
                    status = f"Extracted: {preview}..."
                elif 'error' in result_data:
                    status = f"FAILED: {result_data['error']}"
                    
                summary_lines.append(f"{i+1}. {action_type} - {status}")
                
            history_summary = "\nPrevious actions:\n" + "\n".join(summary_lines)
            
        # Error context
        recent_errors = [a for a in action_history if a.get('result', {}).get('success') is False][-3:]
        error_context = ""
        if recent_errors:
            error_context = "\n⚠️ Recent failed actions:\n" + "\n".join(
                [f"{a.get('action', {}).get('type')} - FAILED: {a.get('result', {}).get('error')}" for a in recent_errors]
            )

        prompt = f"""{self.get_system_prompt()}

═══════════════════════════════════════════════════════════════
📊 CURRENT STATE
═══════════════════════════════════════════════════════════════
🎯 GOAL: {goal}
🌐 URL: {url}

📄 PAGE TEXT (first 3000 chars):
{page_text[:3000]}

🔍 DOM STRUCTURE (USE THESE SELECTORS!):
{dom_structure[:8000]}

{history_summary}
{error_context}

═══════════════════════════════════════════════════════════════
⚡ DECISION TIME
═══════════════════════════════════════════════════════════════
Decide the next action. Respond with JSON only.
"""
        
        return self._generate_json(prompt)

    def synthesize_research(self, sources):
        """
        Synthesize research from multiple sources.
        """
        sources_text = "\n---\n".join([
            f"Source {i+1}: {s.get('title')}\nURL: {s.get('url')}\nContent: {s.get('content', '')[:2000]}"
            for i, s in enumerate(sources)
        ])
        
        prompt = f"""You are a research synthesizer. Given multiple sources, create a comprehensive response.

Sources:
{sources_text}

Create a response with:
1. **Summary**: Brief overview (2-3 sentences)
2. **Detailed Explanation**: Comprehensive info
3. **Key Points**: Bullet points
4. **Sources**: List with links

Format in markdown. Be comprehensive but concise."""

        try:
            response = self.model.generate_content(prompt)
            return response.text
        except Exception as e:
            return f"Error synthesizing research: {str(e)}"

    def _generate_json(self, prompt):
        """Helper to generate and parse JSON response."""
        try:
            response = self.model.generate_content(prompt)
            text = response.text
            
            # Extract JSON
            import re
            json_match = re.search(r'\{[\s\S]*\}', text)
            if not json_match:
                raise ValueError("No JSON found in response")
                
            return json.loads(json_match.group(0))
            
        except Exception as e:
            # Fallback for errors
            print(f"Gemini Error: {e}", file=sys.stderr)
            return {
                "thought": f"Error calling AI: {str(e)}. Will try to extract content.",
                "action": {
                    "type": "extract",
                    "data": {}
                }
            }
