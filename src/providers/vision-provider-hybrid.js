/**
 * Hybrid Vision Provider
 * Combines Vision + DOM analysis for best accuracy
 */
import VisionProvider from './vision-provider.js'; // Same directory
import DOMInspector from '../utils/dom-inspector.js';

class HybridVisionProvider {
  constructor(page) {
    this.visionProvider = new VisionProvider('auto');
    this.domInspector = new DOMInspector(page);
    this.page = page;
  }

  /**
   * Hybrid approach: Vision identifies, DOM confirms
   */
  async seeAndDecide(context, screenshot) {
    // Step 1: Vision identifies what to click
    const visionDecision = await this.visionProvider.seeAndDecide(context, screenshot);
    
    // Step 2: If it's a click action, verify with DOM
    if (visionDecision.action.type === 'click') {
      const { x, y } = visionDecision.action.data;
      
      // Get element at coordinates
      const element = await this.page.evaluate((x, y) => {
        const el = document.elementFromPoint(x, y);
        if (el) {
          const rect = el.getBoundingClientRect();
          return {
            tag: el.tagName.toLowerCase(),
            id: el.id,
            classes: el.className,
            centerX: Math.round(rect.left + rect.width / 2),
            centerY: Math.round(rect.top + rect.height / 2),
            selector: el.id ? `#${el.id}` : 
                     el.className ? `.${el.className.split(' ')[0]}` : 
                     el.tagName.toLowerCase()
          };
        }
        return null;
      }, x, y);
      
      if (element) {
        // Use DOM-calculated center for accuracy
        visionDecision.action.data.x = element.centerX;
        visionDecision.action.data.y = element.centerY;
        visionDecision.thought += ` (Verified with DOM: ${element.tag} at center ${element.centerX}, ${element.centerY})`;
      }
    }
    
    return visionDecision;
  }

  /**
   * Find element by description using both vision and DOM
   */
  async findElement(description) {
    // Try DOM first (faster)
    const domInfo = await this.domInspector.getFormattedDOMInfo();
    const domMatch = this.findInDOM(domInfo, description);
    
    if (domMatch) {
      return domMatch;
    }
    
    // Fallback to vision
    const screenshot = await this.page.screenshot({ type: 'png', fullPage: false });
    return await this.visionProvider.findElement(screenshot, description);
  }

  findInDOM(domInfo, description) {
    // Simple text matching in DOM
    const lowerDesc = description.toLowerCase();
    // Implementation would search DOM info for matching elements
    return null;
  }
}

export default HybridVisionProvider;

