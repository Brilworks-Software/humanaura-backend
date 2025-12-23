/**
 * DOM Inspector
 * Provides detailed DOM structure analysis for better selector generation
 */
class DOMInspector {
  constructor(page) {
    this.page = page;
  }

  /**
   * Inspects a specific element and returns detailed information
   * @param {string} selector - CSS selector for the element
   * @returns {Promise<Object>} Detailed element information
   */
  async inspectElement(selector) {
    if (!this.page) throw new Error('Page not available');

    try {
      const elementInfo = await this.page.evaluate((sel) => {
        const element = document.querySelector(sel);
        if (!element) return null;

        const rect = element.getBoundingClientRect();
        const styles = window.getComputedStyle(element);
        const attrs = {};
        
        Array.from(element.attributes).forEach(attr => {
          attrs[attr.name] = attr.value;
        });

        // Generate all possible selectors
        const selectors = [];
        if (element.id) selectors.push(`#${element.id}`);
        if (attrs.class) {
          attrs.class.split(' ').filter(c => c).forEach(cls => {
            selectors.push(`.${cls}`);
          });
        }
        if (attrs.name) selectors.push(`[name="${attrs.name}"]`);
        if (attrs['data-testid']) selectors.push(`[data-testid="${attrs['data-testid']}"]`);
        if (attrs['aria-label']) selectors.push(`[aria-label="${attrs['aria-label']}"]`);
        if (attrs.placeholder) selectors.push(`[placeholder="${attrs.placeholder}"]`);
        if (attrs.type) selectors.push(`${element.tagName.toLowerCase()}[type="${attrs.type}"]`);
        
        // XPath
        const getXPath = (el) => {
          if (el.id) return `//*[@id="${el.id}"]`;
          if (el === document.body) return '/html/body';
          let ix = 0;
          const siblings = el.parentNode.childNodes;
          for (let i = 0; i < siblings.length; i++) {
            const sibling = siblings[i];
            if (sibling === el) {
              return getXPath(el.parentNode) + '/' + el.tagName.toLowerCase() + '[' + (ix + 1) + ']';
            }
            if (sibling.nodeType === 1 && sibling.tagName === el.tagName) {
              ix++;
            }
          }
        };

        return {
          tag: element.tagName.toLowerCase(),
          text: element.innerText?.trim() || element.textContent?.trim() || '',
          visible: element.offsetParent !== null,
          selectors: selectors,
          xpath: getXPath(element),
          attributes: attrs,
          position: {
            x: Math.round(rect.x),
            y: Math.round(rect.y),
            width: Math.round(rect.width),
            height: Math.round(rect.height),
          },
          styles: {
            display: styles.display,
            visibility: styles.visibility,
            opacity: styles.opacity,
            zIndex: styles.zIndex,
          },
          parent: element.parentElement?.tagName.toLowerCase() || null,
          children: Array.from(element.children).map(child => ({
            tag: child.tagName.toLowerCase(),
            text: child.innerText?.trim().substring(0, 50),
          })),
        };
      }, selector);

      return elementInfo;
    } catch (error) {
      return { error: error.message };
    }
  }

  /**
   * Gets comprehensive DOM structure for the page
   * @returns {Promise<Object>} Full DOM structure
   */
  async getDOMStructure() {
    if (!this.page) throw new Error('Page not available');

    try {
      const structure = await this.page.evaluate(() => {
        const info = {
          inputs: [],
          buttons: [],
          links: [],
          interactive: [],
          forms: [],
          sections: [],
        };

        // Inspect all input fields
        document.querySelectorAll('input, textarea, select').forEach((el, idx) => {
          const rect = el.getBoundingClientRect();
          const attrs = {};
          Array.from(el.attributes).forEach(attr => {
            attrs[attr.name] = attr.value;
          });

          const selectors = [];
          if (el.id) selectors.push(`#${el.id}`);
          if (attrs.class) {
            attrs.class.split(' ').filter(c => c).forEach(cls => {
              selectors.push(`.${cls}`);
            });
          }
          if (attrs.name) selectors.push(`[name="${attrs.name}"]`);
          if (attrs.placeholder) selectors.push(`[placeholder="${attrs.placeholder}"]`);
          if (attrs.type) selectors.push(`input[type="${attrs.type}"]`);
          if (attrs['aria-label']) selectors.push(`[aria-label="${attrs['aria-label']}"]`);
          if (attrs['data-testid']) selectors.push(`[data-testid="${attrs['data-testid']}"]`);

          // For select elements, get options
          let options = [];
          if (el.tagName.toLowerCase() === 'select') {
            options = Array.from(el.options).map(opt => ({
              value: opt.value,
              text: opt.text.trim(),
              selected: opt.selected,
              index: opt.index
            }));
          }

          info.inputs.push({
            index: idx,
            tag: el.tagName.toLowerCase(),
            type: attrs.type || 'text',
            placeholder: attrs.placeholder || '',
            name: attrs.name || '',
            id: attrs.id || '',
            value: el.value || '',
            visible: el.offsetParent !== null,
            selectors: selectors,
            options: options, // For select elements
            position: {
              x: Math.round(rect.x),
              y: Math.round(rect.y),
              width: Math.round(rect.width),
              height: Math.round(rect.height),
            },
          });
        });

        // Inspect all buttons and clickable elements
        document.querySelectorAll('button, [role="button"], a, [onclick], [data-testid]').forEach((el, idx) => {
          const text = el.innerText?.trim() || el.textContent?.trim() || '';
          if (!text && !el.getAttribute('aria-label') && !el.getAttribute('title')) return;

          const rect = el.getBoundingClientRect();
          const attrs = {};
          Array.from(el.attributes).forEach(attr => {
            attrs[attr.name] = attr.value;
          });

          const selectors = [];
          if (el.id) selectors.push(`#${el.id}`);
          if (attrs.class) {
            attrs.class.split(' ').filter(c => c).forEach(cls => {
              selectors.push(`.${cls}`);
            });
          }
          if (attrs['data-testid']) selectors.push(`[data-testid="${attrs['data-testid']}"]`);
          if (attrs['aria-label']) selectors.push(`[aria-label="${attrs['aria-label']}"]`);
          if (attrs.title) selectors.push(`[title="${attrs.title}"]`);
          if (text && text.length < 100) {
            selectors.push(`text="${text.substring(0, 50)}"`);
          }

          info.buttons.push({
            index: idx,
            tag: el.tagName.toLowerCase(),
            text: text.substring(0, 100),
            visible: el.offsetParent !== null,
            selectors: selectors,
            position: {
              x: Math.round(rect.x),
              y: Math.round(rect.y),
              width: Math.round(rect.width),
              height: Math.round(rect.height),
            },
          });
        });

        // Inspect forms
        document.querySelectorAll('form').forEach((form, idx) => {
          const inputs = form.querySelectorAll('input, textarea, select');
          info.forms.push({
            index: idx,
            id: form.id || null,
            action: form.action || null,
            method: form.method || null,
            inputCount: inputs.length,
          });
        });

        // Get page sections/landmarks
        document.querySelectorAll('main, section, article, header, footer, nav, [role="main"], [role="search"]').forEach((section, idx) => {
          info.sections.push({
            index: idx,
            tag: section.tagName.toLowerCase(),
            role: section.getAttribute('role') || null,
            id: section.id || null,
            class: section.className || null,
          });
        });

        return info;
      });

      return structure;
    } catch (error) {
      return { error: error.message };
    }
  }

  /**
   * Finds elements by text content
   * @param {string} text - Text to search for
   * @returns {Promise<Array>} Array of matching elements with selectors
   */
  async findElementsByText(text) {
    if (!this.page) throw new Error('Page not available');

    try {
      const matches = await this.page.evaluate((searchText) => {
        const results = [];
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
            if (element && element.offsetParent !== null) {
              const selectors = [];
              if (element.id) selectors.push(`#${element.id}`);
              if (element.className) {
                element.className.split(' ').filter(c => c).forEach(cls => {
                  selectors.push(`.${cls}`);
                });
              }
              if (element.getAttribute('aria-label')) {
                selectors.push(`[aria-label="${element.getAttribute('aria-label')}"]`);
              }

              results.push({
                text: node.textContent.trim(),
                tag: element.tagName.toLowerCase(),
                selectors: selectors,
                visible: element.offsetParent !== null,
              });
            }
          }
        }

        return results;
      }, text);

      return matches;
    } catch (error) {
      return [];
    }
  }

  /**
   * Highlights an element on the page (for debugging)
   * @param {string} selector - CSS selector
   * @param {number} duration - How long to highlight (ms)
   */
  async highlightElement(selector, duration = 2000) {
    if (!this.page) throw new Error('Page not available');

    try {
      await this.page.evaluate(({ sel, dur }) => {
        const element = document.querySelector(sel);
        if (!element) return;

        const originalOutline = element.style.outline;
        const originalZIndex = element.style.zIndex;
        
        element.style.outline = '3px solid red';
        element.style.zIndex = '99999';
        element.style.position = 'relative';

        setTimeout(() => {
          element.style.outline = originalOutline;
          element.style.zIndex = originalZIndex;
        }, dur);
      }, { sel: selector, dur: duration });
    } catch (error) {
      console.warn('Could not highlight element:', error.message);
    }
  }

  /**
   * Gets formatted DOM structure as string for agent
   * @returns {Promise<string>} Formatted DOM information
   */
  async getFormattedDOMInfo() {
    const structure = await this.getDOMStructure();
    
    if (structure.error) {
      return `Error getting DOM structure: ${structure.error}`;
    }

    let result = '=== DOM STRUCTURE ANALYSIS ===\n\n';
    
    if (structure.inputs && structure.inputs.length > 0) {
      result += `INPUT FIELDS (${structure.inputs.length}):\n`;
      structure.inputs.filter(i => i.visible).forEach(input => {
        result += `\n[${input.index}] ${input.tag}${input.type ? `[type="${input.type}"]` : ''}\n`;
        if (input.placeholder) result += `  Placeholder: "${input.placeholder}"\n`;
        if (input.name) result += `  Name: "${input.name}"\n`;
        if (input.id) result += `  ID: "${input.id}"\n`;
        if (input.value) result += `  Current value: "${input.value}"\n`;
        
        // Show label text for checkboxes/radios (IMPORTANT for filters!)
        if ((input.type === 'checkbox' || input.type === 'radio') && input.labelText) {
          result += `  LABEL: "${input.labelText}"\n`;
        }
        
        // Show options for select elements (IMPORTANT for dropdowns!)
        if (input.tag === 'select' && input.options && input.options.length > 0) {
          result += `  OPTIONS (${input.options.length}):\n`;
          input.options.slice(0, 15).forEach(opt => {
            result += `    - "${opt.text}" (value: "${opt.value}")${opt.selected ? ' [CURRENT]' : ''}\n`;
          });
          if (input.options.length > 15) {
            result += `    ... and ${input.options.length - 15} more options\n`;
          }
          result += `  NOTE: Use "select" action with option value/text, or agent will auto-select "Price: Low to High" if available\n`;
        }
        
        result += `  Position: (${input.position.x}, ${input.position.y}) Size: ${input.position.width}x${input.position.height}\n`;
        result += `  Selectors: ${input.selectors.length > 0 ? input.selectors.join(' OR ') : 'input[type="' + input.type + '"]'}\n`;
      });
      result += '\n';
    }

    if (structure.buttons && structure.buttons.length > 0) {
      result += `CLICKABLE ELEMENTS (${structure.buttons.length}):\n`;
      structure.buttons.filter(b => b.visible).slice(0, 30).forEach(button => {
        result += `\n[${button.index}] ${button.tag}: "${button.text}"\n`;
        result += `  Position: (${button.position.x}, ${button.position.y}) Size: ${button.position.width}x${button.position.height}\n`;
        result += `  Selectors: ${button.selectors.join(' OR ')}\n`;
      });
      result += '\n';
    }

    if (structure.forms && structure.forms.length > 0) {
      result += `FORMS (${structure.forms.length}):\n`;
      structure.forms.forEach(form => {
        result += `  Form ${form.index}: ${form.inputCount} inputs, method: ${form.method || 'GET'}\n`;
      });
      result += '\n';
    }

    return result;
  }
}

export default DOMInspector;

