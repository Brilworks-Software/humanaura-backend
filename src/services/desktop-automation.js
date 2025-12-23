/**
 * Desktop Automation using nut-js
 * Provides mouse, keyboard, and screen control capabilities
 */

import { mouse, keyboard, screen, Button, Key } from '@nut-tree-fork/nut-js';

class DesktopAutomation {
  constructor() {
    this.mouse = mouse;
    this.keyboard = keyboard;
    this.screen = screen;
    this.Button = Button;
    this.Key = Key;
  }

  /**
   * Move mouse to coordinates
   * @param {number} x - X coordinate
   * @param {number} y - Y coordinate
   * @returns {Promise<void>}
   */
  async moveMouse(x, y) {
    await this.mouse.setPosition({ x, y });
    console.log(`🖱️  Mouse moved to (${x}, ${y})`);
  }

  /**
   * Click at current position or specific coordinates
   * @param {number} x - Optional X coordinate
   * @param {number} y - Optional Y coordinate
   * @param {string} button - 'left', 'right', or 'middle'
   * @returns {Promise<void>}
   */
  async click(x = null, y = null, button = 'left') {
    if (x !== null && y !== null) {
      await this.moveMouse(x, y);
    }
    
    const buttonMap = {
      'left': Button.LEFT,
      'right': Button.RIGHT,
      'middle': Button.MIDDLE
    };
    
    await this.mouse.click(buttonMap[button] || Button.LEFT);
    console.log(`🖱️  Clicked ${button} button`);
  }

  /**
   * Double click
   * @param {number} x - Optional X coordinate
   * @param {number} y - Optional Y coordinate
   * @returns {Promise<void>}
   */
  async doubleClick(x = null, y = null) {
    if (x !== null && y !== null) {
      await this.moveMouse(x, y);
    }
    await this.mouse.doubleClick(Button.LEFT);
    console.log(`🖱️  Double clicked`);
  }

  /**
   * Type text
   * @param {string} text - Text to type
   * @returns {Promise<void>}
   */
  async type(text) {
    await this.keyboard.type(text);
    console.log(`⌨️  Typed: "${text.substring(0, 50)}${text.length > 50 ? '...' : ''}"`);
  }

  /**
   * Press a key
   * @param {string} key - Key to press (e.g., 'Enter', 'Escape', 'Tab')
   * @returns {Promise<void>}
   */
  async pressKey(key) {
    const keyMap = {
      'Enter': Key.Enter,
      'Return': Key.Return,
      'Escape': Key.Escape,
      'Tab': Key.Tab,
      'Space': Key.Space,
      'Backspace': Key.Backspace,
      'Delete': Key.Delete,
      'Up': Key.Up,
      'Down': Key.Down,
      'Left': Key.Left,
      'Right': Key.Right,
      'Home': Key.Home,
      'End': Key.End,
      'PageUp': Key.PageUp,
      'PageDown': Key.PageDown,
      'F1': Key.F1,
      'F2': Key.F2,
      'F3': Key.F3,
      'F4': Key.F4,
      'F5': Key.F5,
      'F6': Key.F6,
      'F7': Key.F7,
      'F8': Key.F8,
      'F9': Key.F9,
      'F10': Key.F10,
      'F11': Key.F11,
      'F12': Key.F12
    };
    
    await this.keyboard.pressKey(keyMap[key] || Key[key]);
    console.log(`⌨️  Pressed key: ${key}`);
  }

  /**
   * Press key combination (e.g., Ctrl+C, Ctrl+V)
   * @param {Array<string>} keys - Array of keys to press together
   * @returns {Promise<void>}
   */
  async pressKeys(...keys) {
    const keyMap = {
      'Control': Key.LeftControl,
      'Ctrl': Key.LeftControl,
      'Alt': Key.LeftAlt,
      'Shift': Key.LeftShift,
      'Super': Key.LeftSuper,
      'Meta': Key.LeftSuper,
      'Cmd': Key.LeftSuper,
      'Command': Key.LeftSuper
    };
    
    const mappedKeys = keys.map(k => {
      if (keyMap[k]) return keyMap[k];
      if (Key[k]) return Key[k];
      // Single character
      return Key[k.toUpperCase()];
    });
    
    await this.keyboard.pressKey(...mappedKeys);
    console.log(`⌨️  Pressed keys: ${keys.join('+')}`);
  }

  /**
   * Release a key
   * @param {string} key - Key to release
   * @returns {Promise<void>}
   */
  async releaseKey(key) {
    const keyMap = {
      'Control': Key.LeftControl,
      'Ctrl': Key.LeftControl,
      'Alt': Key.LeftAlt,
      'Shift': Key.LeftShift
    };
    
    await this.keyboard.releaseKey(keyMap[key] || Key[key]);
  }

  /**
   * Get screen size
   * @returns {Promise<{width: number, height: number}>}
   */
  async getScreenSize() {
    const size = await this.screen.size();
    return { width: size.width, height: size.height };
  }

  /**
   * Take screenshot
   * @returns {Promise<Buffer>}
   */
  async takeScreenshot() {
    const screenshot = await this.screen.grab();
    console.log(`📸 Screenshot captured: ${screenshot.width}x${screenshot.height}`);
    return screenshot;
  }

  /**
   * Get mouse position
   * @returns {Promise<{x: number, y: number}>}
   */
  async getMousePosition() {
    const pos = await this.mouse.getPosition();
    return { x: pos.x, y: pos.y };
  }

  /**
   * Drag mouse from one position to another
   * @param {number} fromX - Start X
   * @param {number} fromY - Start Y
   * @param {number} toX - End X
   * @param {number} toY - End Y
   * @returns {Promise<void>}
   */
  async drag(fromX, fromY, toX, toY) {
    await this.moveMouse(fromX, fromY);
    await this.mouse.pressButton(Button.LEFT);
    await this.moveMouse(toX, toY);
    await this.mouse.releaseButton(Button.LEFT);
    console.log(`🖱️  Dragged from (${fromX}, ${fromY}) to (${toX}, ${toY})`);
  }

  /**
   * Scroll
   * @param {number} amount - Amount to scroll (positive = down, negative = up)
   * @returns {Promise<void>}
   */
  async scroll(amount) {
    await this.mouse.scrollDown(Math.abs(amount));
    console.log(`🖱️  Scrolled ${amount > 0 ? 'down' : 'up'} by ${Math.abs(amount)}`);
  }

  /**
   * Launch application using keyboard shortcut
   * For example, on Linux: Super+T for terminal
   * @param {string} app - Application name
   * @returns {Promise<void>}
   */
  async launchApp(app) {
    const shortcuts = {
      'terminal': ['Super', 'T'],
      'browser': ['Super', 'B'],
      'files': ['Super', 'E']
    };
    
    if (shortcuts[app.toLowerCase()]) {
      await this.pressKeys(...shortcuts[app.toLowerCase()]);
      console.log(`🚀 Launched ${app} using keyboard shortcut`);
    } else {
      throw new Error(`No keyboard shortcut defined for ${app}`);
    }
  }
}

export default DesktopAutomation;
