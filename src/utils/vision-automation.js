import { Jimp } from 'jimp';
import { createWorker } from 'tesseract.js';

/**
 * Vision-based automation helper
 * Uses Jimp for image processing and Tesseract for OCR
 */
class VisionAutomation {
  constructor(page) {
    this.page = page;
    this.ocrWorker = null;
  }

  async initOCR() {
    if (!this.ocrWorker) {
      this.ocrWorker = await createWorker('eng');
    }
  }

  /**
   * Preprocess image for better OCR
   */
  async preprocessImage(buffer) {
    const image = await Jimp.read(buffer);
    
    // Convert to grayscale
    image.grayscale();
    
    // Increase contrast
    image.contrast(0.3);
    
    // Sharpen
    image.convolute([
      [0, -1, 0],
      [-1, 5, -1],
      [0, -1, 0]
    ]);
    
    return await image.getBufferAsync(Jimp.MIME_PNG);
  }

  /**
   * Find element by visual appearance with image preprocessing
   */
  async findElementByVision(description) {
    const screenshot = await this.page.screenshot();
    await this.initOCR();
    
    // Preprocess for better OCR
    const processed = await this.preprocessImage(screenshot);
    
    const { data } = await this.ocrWorker.recognize(processed);
    
    // Find text matching description
    const words = data.words.filter(w => 
      w.text.toLowerCase().includes(description.toLowerCase()) &&
      w.confidence > 60
    );
    
    if (words.length > 0) {
      const word = words[0];
      return {
        x: word.bbox.x0 + (word.bbox.x1 - word.bbox.x0) / 2,
        y: word.bbox.y0 + (word.bbox.y1 - word.bbox.y0) / 2,
        text: word.text,
        confidence: word.confidence
      };
    }
    
    return null;
  }

  /**
   * Detect clickable elements by analyzing image
   */
  async detectClickableElements() {
    const screenshot = await this.page.screenshot();
    const image = await Jimp.read(screenshot);
    
    const elements = [];
    const width = image.bitmap.width;
    const height = image.bitmap.height;
    
    // Detect edges (buttons, links)
    const edgeMap = new Map();
    
    for (let y = 1; y < height - 1; y += 5) {
      for (let x = 1; x < width - 1; x += 5) {
        const current = Jimp.intToRGBA(image.getPixelColor(x, y));
        const right = Jimp.intToRGBA(image.getPixelColor(x + 1, y));
        const bottom = Jimp.intToRGBA(image.getPixelColor(x, y + 1));
        
        // Calculate edge strength
        const edgeX = Math.abs(current.r - right.r) + Math.abs(current.g - right.g) + Math.abs(current.b - right.b);
        const edgeY = Math.abs(current.r - bottom.r) + Math.abs(current.g - bottom.g) + Math.abs(current.b - bottom.b);
        
        if (edgeX > 50 || edgeY > 50) {
          elements.push({ x, y, strength: edgeX + edgeY });
        }
      }
    }
    
    return elements;
  }

  /**
   * Click element by visual recognition
   */
  async clickByVision(description) {
    const element = await this.findElementByVision(description);
    
    if (element) {
      await this.moveMouseHumanLike(element.x, element.y);
      await this.page.waitForTimeout(200);
      await this.page.mouse.click(element.x, element.y);
      return `Clicked on "${element.text}" at (${element.x}, ${element.y}) [confidence: ${element.confidence}%]`;
    }
    
    return `Could not find element matching "${description}"`;
  }

  /**
   * Type text with human-like delays and errors
   */
  async typeHumanLike(text) {
    for (let i = 0; i < text.length; i++) {
      const char = text[i];
      
      // Random typo (2% chance)
      if (Math.random() < 0.02 && i < text.length - 1) {
        const wrongChar = String.fromCharCode(char.charCodeAt(0) + 1);
        await this.page.keyboard.type(wrongChar);
        await this.page.waitForTimeout(100 + Math.random() * 100);
        await this.page.keyboard.press('Backspace');
        await this.page.waitForTimeout(50 + Math.random() * 50);
      }
      
      await this.page.keyboard.type(char);
      await this.page.waitForTimeout(50 + Math.random() * 150);
    }
  }

  /**
   * Scroll with human-like behavior
   */
  async scrollHumanLike(direction = 'down', distance = 300) {
    const steps = 10 + Math.floor(Math.random() * 5);
    const stepDistance = distance / steps;
    
    for (let i = 0; i < steps; i++) {
      await this.page.mouse.wheel(0, direction === 'down' ? stepDistance : -stepDistance);
      await this.page.waitForTimeout(30 + Math.random() * 70);
    }
  }

  /**
   * Move mouse in human-like curve with micro-movements
   */
  async moveMouseHumanLike(targetX, targetY) {
    const viewport = await this.page.viewportSize();
    const currentPos = {
      x: viewport.width / 2,
      y: viewport.height / 2
    };
    
    const steps = 15 + Math.floor(Math.random() * 10);
    
    for (let i = 0; i <= steps; i++) {
      const progress = i / steps;
      
      // Ease-in-out
      const eased = progress < 0.5 
        ? 2 * progress * progress 
        : 1 - Math.pow(-2 * progress + 2, 2) / 2;
      
      // Add slight curve
      const curve = Math.sin(progress * Math.PI) * 20;
      
      // Add micro-jitter
      const jitterX = (Math.random() - 0.5) * 3;
      const jitterY = (Math.random() - 0.5) * 3;
      
      const x = currentPos.x + (targetX - currentPos.x) * eased + curve + jitterX;
      const y = currentPos.y + (targetY - currentPos.y) * eased + jitterY;
      
      await this.page.mouse.move(x, y);
      await this.page.waitForTimeout(10 + Math.random() * 20);
    }
  }

  async cleanup() {
    if (this.ocrWorker) {
      await this.ocrWorker.terminate();
    }
  }
}

export default VisionAutomation;
