/**
 * Virtual Mouse System
 * Provides visual feedback for mouse interactions during automation
 * Shows a virtual cursor and click indicators on the page
 */

class VirtualMouse {
  constructor(page) {
    this.page = page;
    this.enabled = false;
    this.cursorElement = null;
    this.clickIndicator = null;
  }

  /**
   * Enable virtual mouse with visual cursor
   */
  async enable() {
    if (this.enabled) return;
    this.enabled = true;

    // Inject virtual mouse CSS and cursor into the page
    await this.page.evaluate(() => {
      // Remove existing virtual mouse if any
      const existing = document.getElementById('virtual-mouse-cursor');
      if (existing) existing.remove();

      // Create virtual cursor element
      const cursor = document.createElement('div');
      cursor.id = 'virtual-mouse-cursor';
      cursor.innerHTML = `
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
          <path d="M3 3L10.07 19.97L12.58 12.58L19.97 10.07L3 3Z" fill="#FF4444" stroke="#FFFFFF" stroke-width="2"/>
          <circle cx="3" cy="3" r="2" fill="#FFFFFF"/>
        </svg>
      `;
      cursor.style.position = 'fixed';
      cursor.style.width = '24px';
      cursor.style.height = '24px';
      cursor.style.pointerEvents = 'none';
      cursor.style.zIndex = '2147483647';
      cursor.style.transform = 'translate(-3px, -3px)';
      cursor.style.transition = 'all 0.1s ease-out';
      cursor.style.display = 'block';
      cursor.style.left = '0px';
      cursor.style.top = '0px';
      cursor.style.visibility = 'visible';
      cursor.style.opacity = '1';
      document.body.appendChild(cursor);

      // Create click indicator (ripple effect)
      const clickIndicator = document.createElement('div');
      clickIndicator.id = 'virtual-mouse-click-indicator';
      clickIndicator.style.position = 'fixed';
      clickIndicator.style.width = '40px';
      clickIndicator.style.height = '40px';
      clickIndicator.style.border = '3px solid #FF4444';
      clickIndicator.style.borderRadius = '50%';
      clickIndicator.style.pointerEvents = 'none';
      clickIndicator.style.zIndex = '2147483646';
      clickIndicator.style.transform = 'translate(-50%, -50%) scale(0)';
      clickIndicator.style.opacity = '0';
      clickIndicator.style.transition = 'transform 0.3s ease-out, opacity 0.3s ease-out';
      clickIndicator.style.display = 'block';
      clickIndicator.style.visibility = 'visible';
      document.body.appendChild(clickIndicator);

      // Add styles for hover effects
      const style = document.createElement('style');
      style.id = 'virtual-mouse-styles';
      style.textContent = `
        .virtual-mouse-hover {
          outline: 2px solid #FF4444 !important;
          outline-offset: 2px !important;
          background-color: rgba(255, 68, 68, 0.1) !important;
          transition: all 0.2s ease !important;
        }
        .virtual-mouse-click-target {
          box-shadow: 0 0 0 3px rgba(255, 68, 68, 0.5) !important;
          transform: scale(1.02) !important;
          transition: all 0.2s ease !important;
        }
      `;
      document.head.appendChild(style);
    });

    console.log('🖱️ Virtual mouse enabled');
  }

  /**
   * Disable virtual mouse
   */
  async disable() {
    if (!this.enabled) return;
    this.enabled = false;

    await this.page.evaluate(() => {
      const cursor = document.getElementById('virtual-mouse-cursor');
      const indicator = document.getElementById('virtual-mouse-click-indicator');
      const styles = document.getElementById('virtual-mouse-styles');
      if (cursor) cursor.remove();
      if (indicator) indicator.remove();
      if (styles) styles.remove();
    });

    console.log('🖱️ Virtual mouse disabled');
  }

  /**
   * Move virtual cursor to coordinates
   */
  async moveTo(x, y) {
    if (!this.enabled) return;

    await this.page.evaluate(({ x, y }) => {
      const cursor = document.getElementById('virtual-mouse-cursor');
      if (cursor) {
        cursor.style.left = x + 'px';
        cursor.style.top = y + 'px';
        cursor.style.display = 'block';
      }
    }, { x, y });
  }

  /**
   * Show click animation at coordinates
   */
  async showClick(x, y, duration = 500) {
    if (!this.enabled) return;

    await this.page.evaluate(({ x, y, duration }) => {
      const indicator = document.getElementById('virtual-mouse-click-indicator');
      if (indicator) {
        indicator.style.left = x + 'px';
        indicator.style.top = y + 'px';
        indicator.style.display = 'block';
        indicator.style.transform = 'translate(-50%, -50%) scale(0)';
        indicator.style.opacity = '1';

        // Trigger animation
        setTimeout(() => {
          indicator.style.transform = 'translate(-50%, -50%) scale(2)';
          indicator.style.opacity = '0';
        }, 10);

        // Hide after animation
        setTimeout(() => {
          indicator.style.display = 'none';
        }, duration);
      }
    }, { x, y, duration });
  }

  /**
   * Highlight element before clicking
   */
  async highlightElement(selector) {
    if (!this.enabled) return;

    await this.page.evaluate((sel) => {
      const element = document.querySelector(sel);
      if (element) {
        element.classList.add('virtual-mouse-click-target');
        
        // Get element position for cursor
        const rect = element.getBoundingClientRect();
        const centerX = rect.left + rect.width / 2;
        const centerY = rect.top + rect.height / 2;
        
        const cursor = document.getElementById('virtual-mouse-cursor');
        if (cursor) {
          cursor.style.left = centerX + 'px';
          cursor.style.top = centerY + 'px';
          cursor.style.display = 'block';
        }

        // Remove highlight after animation
        setTimeout(() => {
          element.classList.remove('virtual-mouse-click-target');
        }, 1000);
      }
    }, selector);
  }

  /**
   * Show hover effect on element
   */
  async hoverElement(selector) {
    if (!this.enabled) return;

    await this.page.evaluate((sel) => {
      const element = document.querySelector(sel);
      if (element) {
        element.classList.add('virtual-mouse-hover');
        
        // Move cursor to element
        const rect = element.getBoundingClientRect();
        const centerX = rect.left + rect.width / 2;
        const centerY = rect.top + rect.height / 2;
        
        const cursor = document.getElementById('virtual-mouse-cursor');
        if (cursor) {
          cursor.style.left = centerX + 'px';
          cursor.style.top = centerY + 'px';
          cursor.style.display = 'block';
        }
      }
    }, selector);
  }

  /**
   * Remove hover effect
   */
  async removeHover(selector) {
    if (!this.enabled) return;

    await this.page.evaluate((sel) => {
      const element = document.querySelector(sel);
      if (element) {
        element.classList.remove('virtual-mouse-hover');
      }
    }, selector);
  }

  /**
   * Animate click on element with full feedback
   */
  async animateClick(selector) {
    if (!this.enabled) return;

    try {
      const result = await this.page.evaluate((sel) => {
        const element = document.querySelector(sel);
        if (!element) return null;

        const rect = element.getBoundingClientRect();
        return {
          x: rect.left + rect.width / 2,
          y: rect.top + rect.height / 2,
          width: rect.width,
          height: rect.height
        };
      }, selector);

      if (result) {
        // Highlight element
        await this.highlightElement(selector);
        await this.page.waitForTimeout(200);

        // Show click animation
        await this.showClick(result.x, result.y, 600);

        // Move cursor to element center
        await this.moveTo(result.x, result.y);
      }
    } catch (error) {
      // Silently fail - virtual mouse is optional
      console.warn('Virtual mouse animation failed:', error.message);
    }
  }

  /**
   * Track real mouse movements (optional - for debugging)
   */
  async trackRealMouse() {
    if (!this.enabled) return;

    await this.page.evaluate(() => {
      document.addEventListener('mousemove', (e) => {
        const cursor = document.getElementById('virtual-mouse-cursor');
        if (cursor) {
          cursor.style.left = e.clientX + 'px';
          cursor.style.top = e.clientY + 'px';
          cursor.style.display = 'block';
        }
      });
    });
  }
}

export default VirtualMouse;

