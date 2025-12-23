/**
 * Visual Scanner - Scans page and draws rectangles around interactive elements
 * Analyzes page before taking action for better accuracy
 */

class VisualScanner {
  constructor(page) {
    this.page = page;
    this.scannedElements = [];
  }

  /**
   * Scan entire page and draw rectangles around interactive elements
   */
  async scanAndHighlight() {
    console.log('🔍 Scanning page for interactive elements...');

    const elements = await this.page.evaluate(() => {
      const interactiveSelectors = [
        'button', 'a', 'input', 'textarea', 'select',
        '[role="button"]', '[onclick]', '[role="link"]',
        '[type="submit"]', '[type="button"]', '[href]',
        '[class*="button"]', '[class*="btn"]', '[class*="link"]'
      ];

      const found = [];
      const selector = interactiveSelectors.join(',');
      const elements = document.querySelectorAll(selector);

      elements.forEach((el, index) => {
        const rect = el.getBoundingClientRect();
        const style = window.getComputedStyle(el);
        
        // Check if element is truly visible
        const isVisible = el.offsetParent !== null &&
                         rect.width > 0 && rect.height > 0 &&
                         style.visibility !== 'hidden' &&
                         style.display !== 'none' &&
                         style.opacity !== '0';
        
        if (!isVisible) return;

        const text = el.innerText?.trim() || el.value || el.placeholder || el.getAttribute('aria-label') || el.getAttribute('title') || '';
        const tag = el.tagName.toLowerCase();
        const type = el.type || '';
        const href = el.getAttribute('href') || '';

        // Generate best selector
        let bestSelector = '';
        if (el.id) bestSelector = `#${el.id}`;
        else if (el.name) bestSelector = `[name="${el.name}"]`;
        else if (el.className && typeof el.className === 'string') {
          const classes = el.className.split(' ').filter(c => c && !c.match(/^[0-9]/));
          if (classes.length > 0) bestSelector = `.${classes[0]}`;
        }
        else if (text && text.length < 30) bestSelector = `text="${text}"`;

        found.push({
          index,
          x: rect.left + window.scrollX,
          y: rect.top + window.scrollY,
          width: rect.width,
          height: rect.height,
          text: text.substring(0, 50),
          tag,
          type,
          href,
          id: el.id,
          className: el.className,
          selector: bestSelector,
          isClickable: tag === 'button' || tag === 'a' || el.onclick !== null,
          isInput: tag === 'input' || tag === 'textarea' || tag === 'select'
        });
      });

      return found;
    });

    this.scannedElements = elements;

    // Draw rectangles around all found elements
    await this.drawRectangles(elements);

    console.log(`✅ Found ${elements.length} interactive elements`);
    return elements;
  }

  /**
   * Draw rectangles around elements with labels
   */
  async drawRectangles(elements) {
    await this.page.evaluate((els) => {
      // Remove existing scanner overlay
      const existing = document.getElementById('visual-scanner-overlay');
      if (existing) existing.remove();

      // Create overlay container
      const overlay = document.createElement('div');
      overlay.id = 'visual-scanner-overlay';
      overlay.style.position = 'fixed';
      overlay.style.top = '0';
      overlay.style.left = '0';
      overlay.style.width = '100%';
      overlay.style.height = '100%';
      overlay.style.pointerEvents = 'none';
      overlay.style.zIndex = '2147483645';
      overlay.style.display = 'block';

      // Draw rectangle for each element
      els.forEach((el, i) => {
        const rect = document.createElement('div');
        rect.className = 'scanner-rect';
        rect.style.position = 'fixed';
        rect.style.left = el.x + 'px';
        rect.style.top = el.y + 'px';
        rect.style.width = el.width + 'px';
        rect.style.height = el.height + 'px';
        rect.style.border = '2px solid #00FF00';
        rect.style.backgroundColor = 'rgba(0, 255, 0, 0.1)';
        rect.style.pointerEvents = 'none';
        rect.style.transition = 'all 0.3s ease';

        // Add label
        const label = document.createElement('div');
        label.style.position = 'absolute';
        label.style.top = '-20px';
        label.style.left = '0';
        label.style.backgroundColor = '#00FF00';
        label.style.color = '#000';
        label.style.padding = '2px 6px';
        label.style.fontSize = '11px';
        label.style.fontWeight = 'bold';
        label.style.borderRadius = '3px';
        label.style.whiteSpace = 'nowrap';
        label.textContent = `${i + 1}: ${el.tag}${el.text ? ' - ' + el.text.substring(0, 20) : ''}`;

        rect.appendChild(label);
        overlay.appendChild(rect);
      });

      document.body.appendChild(overlay);

      // Animate rectangles appearing
      setTimeout(() => {
        const rects = document.querySelectorAll('.scanner-rect');
        rects.forEach((rect, i) => {
          setTimeout(() => {
            rect.style.opacity = '1';
          }, i * 20);
        });
      }, 10);
    }, elements);

    // Keep rectangles visible for 2 seconds
    await this.page.waitForTimeout(2000);
  }

  /**
   * Clear all drawn rectangles
   */
  async clearRectangles() {
    await this.page.evaluate(() => {
      const overlay = document.getElementById('visual-scanner-overlay');
      if (overlay) overlay.remove();
    });
  }

  /**
   * Find element by description from scanned elements
   */
  findElementByDescription(description) {
    const desc = description.toLowerCase();
    
    return this.scannedElements.find(el => {
      const text = el.text.toLowerCase();
      const tag = el.tag.toLowerCase();
      const type = el.type.toLowerCase();
      
      return text.includes(desc) || 
             tag.includes(desc) || 
             type.includes(desc) ||
             el.id?.toLowerCase().includes(desc) ||
             el.className?.toLowerCase().includes(desc);
    });
  }

  /**
   * Highlight specific element from scan
   */
  async highlightElement(elementIndex) {
    await this.page.evaluate((index) => {
      const rects = document.querySelectorAll('.scanner-rect');
      if (rects[index]) {
        rects[index].style.border = '3px solid #FF0000';
        rects[index].style.backgroundColor = 'rgba(255, 0, 0, 0.2)';
        rects[index].style.transform = 'scale(1.05)';
      }
    }, elementIndex);
  }

  /**
   * Get element info for AI analysis
   */
  getElementsForAI() {
    return this.scannedElements.map((el, i) => ({
      index: i + 1,
      type: `${el.tag}${el.type ? `[${el.type}]` : ''}`,
      text: el.text,
      position: `(${Math.round(el.x)}, ${Math.round(el.y)})`,
      size: `${Math.round(el.width)}x${Math.round(el.height)}`
    }));
  }
}

export default VisualScanner;
