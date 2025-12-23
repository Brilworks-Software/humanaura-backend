import GeminiClient from './gemini.js';

/**
 * Research Synthesizer - Perplexity-like feature
 * Searches the web, gathers information from multiple sources, and synthesizes a comprehensive response
 */
class ResearchSynthesizer {
  constructor() {
    this.gemini = new GeminiClient();
  }

  /**
   * Synthesize information from multiple sources into a comprehensive response
   * @param {string} query - The research query
   * @param {Array<Object>} sources - Array of {url, content, title} objects
   * @returns {Promise<string>} Synthesized response
   */
  async synthesize(query, sources) {
    // Create a mapping of source numbers to URLs for post-processing
    const sourceMap = {};
    sources.forEach((source, index) => {
      sourceMap[`Source ${index + 1}`] = source.url;
    });

    const sourcesText = sources.map((source, index) => {
      return `[Source ${index + 1}: ${source.title || source.url}]
URL: ${source.url}
Content: ${source.content.substring(0, 2000)}`;
    }).join('\n\n');

    const prompt = `You are a research assistant similar to Perplexity AI. Your task is to synthesize information from multiple web sources to provide a comprehensive, accurate, and well-structured answer.

RESEARCH QUERY: ${query}

SOURCES GATHERED:
${sourcesText}

INSTRUCTIONS:
1. Analyze all the information from the sources above
2. Synthesize a comprehensive answer that addresses the query
3. When citing sources, use the actual URL in parentheses, not source numbers (e.g., "According to research (https://example.com)...")
4. If sources conflict, mention the different perspectives
5. Structure your response clearly with:
   - A brief summary/answer at the top
   - Detailed explanation
   - Key points or takeaways
   - Source citations with actual URLs
6. Be accurate, objective, and comprehensive
7. If information is incomplete, mention what's missing
8. Write in a clear, professional tone
9. IMPORTANT: Always cite using actual URLs from the sources, never use "Source 1", "Source 2" etc.

Provide your synthesized response:`;

    try {
      const result = await this.gemini.model.generateContent(prompt);
      const response = await result.response;
      let text = response.text();
      
      // Replace any remaining "Source X" references with actual URLs
      Object.keys(sourceMap).forEach(sourceRef => {
        const url = sourceMap[sourceRef];
        const regex = new RegExp(`\\(${sourceRef}\\)`, 'g');
        text = text.replace(regex, `(${url})`);
        // Also replace without parentheses
        const regex2 = new RegExp(`${sourceRef}(?![0-9])`, 'g');
        text = text.replace(regex2, url);
      });
      
      return text;
    } catch (error) {
      throw new Error(`Synthesis failed: ${error.message}`);
    }
  }

  /**
   * Extract main content from a page
   * @param {string} pageText - Full page text
   * @param {string} url - Page URL
   * @returns {Object} Extracted content with title
   */
  extractMainContent(pageText, url) {
    // Try to extract title from the beginning of the text
    const lines = pageText.split('\n').filter(line => line.trim().length > 0);
    const title = lines[0]?.substring(0, 200) || url;
    
    // Get main content (first 3000 chars, skipping navigation/header noise)
    const content = pageText
      .split('\n')
      .filter(line => {
        const lower = line.toLowerCase();
        // Skip navigation, headers, footers
        return !lower.includes('cookie') && 
               !lower.includes('privacy') && 
               !lower.includes('terms') &&
               !lower.includes('menu') &&
               !lower.includes('skip to') &&
               line.trim().length > 20;
      })
      .join('\n')
      .substring(0, 3000);

    return {
      title: title.substring(0, 150),
      content: content || pageText.substring(0, 3000),
      url
    };
  }
}

export default ResearchSynthesizer;

