/**
 * Selector Helper Service
 * Validates and suggests correct CSS selectors
 * Helps fix common selector mistakes
 */
class SelectorHelper {
  constructor(page) {
    this.page = page;
  }

  /**
   * Validates a CSS selector
   * @param {string} selector - CSS selector to validate
   * @returns {Object} Validation result with suggestions
   */
  async validateSelector(selector) {
    if (!this.page) {
      return { valid: false, error: 'Page not available' };
    }

    try {
      // Check if selector is valid CSS syntax
      const isValidSyntax = this.isValidCSSSelector(selector);
      
      if (!isValidSyntax) {
        return {
          valid: false,
          error: 'Invalid CSS selector syntax',
          suggestions: this.suggestFix(selector)
        };
      }

      // Try to find the element
      const count = await this.page.locator(selector).count();
      const isVisible = count > 0 ? await this.page.locator(selector).first().isVisible().catch(() => false) : false;

      return {
        valid: true,
        count,
        isVisible,
        selector
      };
    } catch (error) {
      return {
        valid: false,
        error: error.message,
        suggestions: this.suggestFix(selector)
      };
    }
  }

  /**
   * Checks if selector has valid CSS syntax
   * @param {string} selector - Selector to check
   * @returns {boolean}
   */
  isValidCSSSelector(selector) {
    // Common invalid patterns
    const invalidPatterns = [
      /\[text=['"]/,  // a[text='...'] is invalid
      /\[text=/,       // a[text=...] is invalid
    ];

    for (const pattern of invalidPatterns) {
      if (pattern.test(selector)) {
        return false;
      }
    }

    // Try to validate with browser
    try {
      // Basic validation - check for common mistakes
      if (selector.includes("text='") || selector.includes('text="')) {
        return false;
      }
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Suggests fixes for invalid selectors
   * @param {string} selector - Invalid selector
   * @returns {Array<string>} Array of suggested fixes
   */
  suggestFix(selector) {
    const suggestions = [];

    // Fix a[text='...'] pattern
    if (selector.match(/\[text=['"]([^'"]+)['"]\]/)) {
      const match = selector.match(/\[text=['"]([^'"]+)['"]\]/);
      const text = match[1];
      const baseSelector = selector.replace(/\[text=['"][^'"]+['"]\]/, '');
      
      suggestions.push(`${baseSelector}:has-text("${text}")`);
      suggestions.push(`text="${text}"`);
      suggestions.push(`[aria-label*="${text}"]`);
      suggestions.push(`//a[contains(text(), "${text}")]`); // XPath
    }

    // Fix other common issues
    if (selector.includes('text=')) {
      suggestions.push('Use :has-text() or text= selector instead of [text=]');
    }

    return suggestions;
  }

  /**
   * Finds element by text and returns valid selectors
   * @param {string} text - Text to find
   * @returns {Promise<Array>} Array of valid selectors
   */
  async findSelectorsByText(text) {
    if (!this.page) return [];

    try {
      const selectors = await this.page.evaluate((searchText) => {
        const results = [];
        
        // Find all elements containing the text
        const walker = document.createTreeWalker(
          document.body,
          NodeFilter.SHOW_TEXT,
          null,
          false
        );

        let node;
        while (node = walker.nextNode()) {
          if (node.textContent.includes(searchText)) {
            const element = node.parentElement;
            if (element) {
              // Generate multiple selector options
              const options = [];
              
              // ID selector
              if (element.id) {
                options.push(`#${element.id}`);
              }
              
              // Class selector
              if (element.className && typeof element.className === 'string') {
                const classes = element.className.split(' ').filter(c => c);
                if (classes.length > 0) {
                  options.push(`.${classes[0]}`);
                }
              }
              
              // Aria-label
              if (element.getAttribute('aria-label')) {
                options.push(`[aria-label="${element.getAttribute('aria-label')}"]`);
              }
              
              // Tag + text
              options.push(`${element.tagName.toLowerCase()}:has-text("${searchText}")`);
              
              // XPath
              const xpath = this.getXPath(element);
              if (xpath) {
                options.push(`xpath=${xpath}`);
              }
              
              results.push({
                text: element.textContent.trim().substring(0, 50),
                tag: element.tagName.toLowerCase(),
                selectors: options,
                visible: element.offsetParent !== null
              });
            }
          }
        }

        return results;
      }, text);

      return selectors;
    } catch (error) {
      return [];
    }
  }

  /**
   * Gets XPath for an element
   * @param {Element} element - DOM element
   * @returns {string} XPath
   */
  getXPath(element) {
    if (element.id) {
      return `//*[@id="${element.id}"]`;
    }
    
    const parts = [];
    let current = element;
    
    while (current && current.nodeType === Node.ELEMENT_NODE) {
      let index = 1;
      let sibling = current.previousElementSibling;
      
      while (sibling) {
        if (sibling.tagName === current.tagName) {
          index++;
        }
        sibling = sibling.previousElementSibling;
      }
      
      const tagName = current.tagName.toLowerCase();
      parts.unshift(`${tagName}[${index}]`);
      current = current.parentElement;
    }
    
    return '/' + parts.join('/');
  }

  /**
   * Analyzes a failed selector and provides debugging info
   * @param {string} selector - Failed selector
   * @returns {Promise<Object>} Debug information
   */
  async debugSelector(selector) {
    if (!this.page) {
      return { error: 'Page not available' };
    }

    try {
      const debugInfo = await this.page.evaluate((sel) => {
        const info = {
          selector: sel,
          exists: false,
          visible: false,
          alternatives: [],
          similarElements: []
        };

        try {
          const element = document.querySelector(sel);
          if (element) {
            info.exists = true;
            info.visible = element.offsetParent !== null;
            info.tagName = element.tagName.toLowerCase();
            info.id = element.id || null;
            info.classes = element.className || null;
            info.ariaLabel = element.getAttribute('aria-label') || null;
          }
        } catch (e) {
          // Selector is invalid
        }

        // Find similar elements
        const allElements = document.querySelectorAll('*');
        allElements.forEach(el => {
          if (el.offsetParent !== null) {
            const alt = {
              tag: el.tagName.toLowerCase(),
              id: el.id || null,
              classes: el.className || null,
              text: el.textContent?.trim().substring(0, 30) || null
            };
            info.similarElements.push(alt);
          }
        });

        return info;
      }, selector);

      return debugInfo;
    } catch (error) {
      return { error: error.message };
    }
  }
}

export default SelectorHelper;

