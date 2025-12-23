/**
 * Video Analyzer
 * Analyzes screen recordings to extract actions and learn tasks
 * Uses frame extraction and vision AI to understand user actions
 */

import { exec } from 'child_process';
import { promisify } from 'util';
import { join } from 'path';
import { mkdir, readdir, unlink } from 'fs/promises';
import { existsSync } from 'fs';
import VisionProvider from '../providers/vision-provider.js';

const execAsync = promisify(exec);

class VideoAnalyzer {
  constructor() {
    this.visionProvider = new VisionProvider('auto');
    this.framesDir = join(process.cwd(), 'temp_frames');
    this.tasksDir = join(process.cwd(), 'learned_tasks');
  }

  /**
   * Ensures required directories exist
   */
  async ensureDirectories() {
    if (!existsSync(this.framesDir)) {
      await mkdir(this.framesDir, { recursive: true });
    }
    if (!existsSync(this.tasksDir)) {
      await mkdir(this.tasksDir, { recursive: true });
    }
  }

  /**
   * Extracts frames from video file
   * @param {string} videoPath - Path to video file
   * @param {number} fps - Frames per second to extract (default: 1 frame per second)
   * @returns {Promise<string[]>} Array of frame file paths
   */
  async extractFrames(videoPath, fps = 1) {
    await this.ensureDirectories();
    
    const outputPattern = join(this.framesDir, 'frame_%04d.png');
    
    try {
      // Use ffmpeg to extract frames
      // Check if ffmpeg is available
      try {
        await execAsync('ffmpeg -version');
      } catch (e) {
        throw new Error('ffmpeg is not installed. Please install ffmpeg to use video analysis.');
      }

      // Extract frames at specified FPS
      const command = `ffmpeg -i "${videoPath}" -vf "fps=${fps}" -y "${outputPattern}"`;
      await execAsync(command);
      
      // Get all extracted frames
      const files = await readdir(this.framesDir);
      const frameFiles = files
        .filter(f => f.startsWith('frame_') && f.endsWith('.png'))
        .sort()
        .map(f => join(this.framesDir, f));
      
      console.log(`✓ Extracted ${frameFiles.length} frames from video`);
      return frameFiles;
    } catch (error) {
      throw new Error(`Failed to extract frames: ${error.message}`);
    }
  }

  /**
   * Analyzes a frame to detect actions and UI elements
   * @param {string} framePath - Path to frame image
   * @param {string} previousFramePath - Path to previous frame (for change detection)
   * @returns {Promise<Object>} Detected actions and elements
   */
  async analyzeFrame(framePath, previousFramePath = null) {
    try {
      const fs = await import('fs/promises');
      const frameBuffer = await fs.readFile(framePath);
      
      // Use Gemini Vision API directly for better desktop understanding
      const { GoogleGenerativeAI } = await import('@google/generative-ai');
      const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
      const model = genAI.getGenerativeModel({ model: 'gemini-2.0-flash-exp' });
      
      // Convert image to base64
      const base64Image = frameBuffer.toString('base64');
      
      const previousContext = previousFramePath 
        ? 'Compare this frame with the previous frame to detect what changed.'
        : 'This is the first frame of the recording.';
      
      const prompt = `You are analyzing a screen recording to learn a desktop automation task.

${previousContext}

Analyze this screenshot carefully and identify:
1. What application is visible? (e.g., Notes, VS Code, Browser, Finder, etc.)
2. What text is visible on screen? (especially selected/highlighted text)
3. What actions might be happening? (clicking, typing, copying, pasting, selecting text)
4. What changed from the previous frame? (if applicable)

Focus on:
- Desktop applications (Notes, TextEdit, VS Code, etc.)
- Text selection (highlighted text)
- Copy/paste operations (Cmd+C, Cmd+V indicators)
- Typing into applications
- Clicking on UI elements
- Keyboard shortcuts

Respond in JSON format:
{
  "application": "name of the app visible",
  "visibleText": "any text visible on screen, especially selected text",
  "actionType": "click | type | copy | paste | select_text | shortcut | other",
  "actionDescription": "detailed description of what the user is doing",
  "coordinates": {"x": 100, "y": 200},  // if clicking
  "textContent": "text being typed or pasted",  // if typing/pasting
  "shortcut": "Cmd+C | Cmd+V | etc.",  // if keyboard shortcut
  "selectedText": "text that appears selected/highlighted"
}`;

      const result = await model.generateContent([
        {
          inlineData: {
            mimeType: 'image/png',
            data: base64Image,
          },
        },
        prompt,
      ]);
      
      const response = result.response;
      const text = response.text();
      
      // Parse JSON from response
      let analysisData;
      try {
        // Extract JSON from markdown code blocks if present
        const jsonMatch = text.match(/```json\s*([\s\S]*?)\s*```/) || text.match(/```\s*([\s\S]*?)\s*```/) || [null, text];
        const jsonText = jsonMatch[1] || text;
        analysisData = JSON.parse(jsonText);
      } catch (e) {
        // Fallback: try to extract JSON object
        const jsonObjMatch = text.match(/\{[\s\S]*\}/);
        if (jsonObjMatch) {
          analysisData = JSON.parse(jsonObjMatch[0]);
        } else {
          // Create default structure from text
          analysisData = {
            application: 'unknown',
            visibleText: text.substring(0, 200),
            actionType: 'other',
            actionDescription: text,
          };
        }
      }
      
      // Convert to our format
      const detectedActions = [];
      if (analysisData.actionType && analysisData.actionType !== 'other') {
        detectedActions.push({
          type: analysisData.actionType,
          application: analysisData.application,
          text: analysisData.textContent || analysisData.selectedText,
          shortcut: analysisData.shortcut,
          coordinates: analysisData.coordinates,
          description: analysisData.actionDescription,
        });
      }
      
      return {
        framePath,
        timestamp: Date.now(),
        analysis: analysisData.actionDescription || 'Frame analyzed',
        application: analysisData.application,
        visibleText: analysisData.visibleText,
        detectedElements: [],
        detectedActions,
      };
    } catch (error) {
      console.error('Frame analysis error:', error.message);
      return {
        framePath,
        timestamp: Date.now(),
        analysis: null,
        detectedElements: [],
        detectedActions: [],
        error: error.message,
      };
    }
  }

  /**
   * Analyzes video to extract task sequence
   * @param {string} videoPath - Path to video file
   * @param {Object} options - Analysis options
   * @returns {Promise<Object>} Learned task with action sequence
   */
  async analyzeVideo(videoPath, options = {}) {
    const { fps = 1, callback = null } = options;
    
    try {
      console.log('📹 Starting video analysis...');
      
      // Step 1: Extract frames
      if (callback) callback({ step: 'extracting_frames', message: 'Extracting frames from video...' });
      const frames = await this.extractFrames(videoPath, fps);
      
      if (frames.length === 0) {
        throw new Error('No frames extracted from video');
      }
      
      // Step 2: Analyze each frame
      if (callback) callback({ step: 'analyzing_frames', message: `Analyzing ${frames.length} frames...` });
      const frameAnalyses = [];
      
      for (let i = 0; i < frames.length; i++) {
        const frame = frames[i];
        const previousFrame = i > 0 ? frames[i - 1] : null;
        
        if (callback) {
          callback({ 
            step: 'analyzing_frames', 
            message: `Analyzing frame ${i + 1}/${frames.length}...`,
            progress: (i + 1) / frames.length 
          });
        }
        
        const analysis = await this.analyzeFrame(frame, previousFrame);
        frameAnalyses.push(analysis);
        
        // Small delay to avoid rate limiting
        await new Promise(resolve => setTimeout(resolve, 500));
      }
      
      // Step 3: Detect action sequence
      if (callback) callback({ step: 'detecting_actions', message: 'Detecting action sequence...' });
      const actionSequence = this.detectActionSequence(frameAnalyses);
      
      // Step 4: Generate task description
      const taskDescription = this.generateTaskDescription(actionSequence);
      
      // Step 5: Clean up frames
      await this.cleanupFrames();
      
      const learnedTask = {
        id: `task_${Date.now()}`,
        name: taskDescription.name,
        description: taskDescription.description,
        actionSequence,
        frameCount: frames.length,
        createdAt: new Date().toISOString(),
        videoPath,
      };
      
      console.log(`✓ Video analysis complete. Learned ${actionSequence.length} actions.`);
      
      return learnedTask;
    } catch (error) {
      // Clean up on error
      await this.cleanupFrames().catch(() => {});
      throw error;
    }
  }

  /**
   * Detects action sequence from frame analyses
   * @param {Array} frameAnalyses - Array of frame analysis results
   * @returns {Array} Sequence of detected actions
   */
  detectActionSequence(frameAnalyses) {
    const actions = [];
    let lastAction = null;
    let accumulatedText = '';
    
    for (let i = 0; i < frameAnalyses.length; i++) {
      const current = frameAnalyses[i];
      
      // Skip if no actions detected
      if (!current.detectedActions || current.detectedActions.length === 0) {
        continue;
      }
      
      const detectedAction = current.detectedActions[0];
      
      // Group similar consecutive actions
      if (lastAction && 
          lastAction.type === detectedAction.type &&
          lastAction.application === detectedAction.application) {
        // Accumulate text if typing
        if (detectedAction.type === 'type' && detectedAction.text) {
          accumulatedText += detectedAction.text;
        }
        continue;
      }
      
      // Save accumulated text if we have it
      if (accumulatedText && lastAction) {
        lastAction.text = accumulatedText;
        accumulatedText = '';
      }
      
      // Create action object
      const action = this.createActionFromDetection(detectedAction, current);
      
      if (action) {
        actions.push({
          timestamp: current.timestamp,
          frameIndex: i,
          action,
        });
        lastAction = action;
        
        // Start accumulating if typing
        if (detectedAction.type === 'type' && detectedAction.text) {
          accumulatedText = detectedAction.text;
        }
      }
    }
    
    // Save any remaining accumulated text
    if (accumulatedText && lastAction) {
      lastAction.text = accumulatedText;
    }
    
    return actions;
  }
  
  /**
   * Creates a proper action object from detected action
   * @param {Object} detectedAction - Detected action from frame
   * @param {Object} frameAnalysis - Full frame analysis
   * @returns {Object} Action object
   */
  createActionFromDetection(detectedAction, frameAnalysis) {
    const { type, application, text, shortcut, coordinates, description } = detectedAction;
    
    // Map action types to agent actions
    switch (type) {
      case 'copy':
        return {
          type: 'press_shortcut',
          data: {
            shortcut: shortcut || (process.platform === 'darwin' ? 'Meta+C' : 'Control+C'),
            description: description || 'Copy selected text',
          },
        };
        
      case 'paste':
        return {
          type: 'press_shortcut',
          data: {
            shortcut: shortcut || (process.platform === 'darwin' ? 'Meta+V' : 'Control+V'),
            description: description || 'Paste text',
          },
        };
        
      case 'type':
        if (application && (application.toLowerCase().includes('notes') || application.toLowerCase().includes('text'))) {
          return {
            type: 'launch_app',
            data: {
              appName: application.toLowerCase().includes('notes') ? 'notes' : 'textedit',
            },
          };
        } else if (text) {
          return {
            type: 'type_text',
            data: {
              text: text,
              appName: application ? application.toLowerCase() : null,
            },
          };
        }
        break;
        
      case 'select_text':
        // Text selection usually happens before copy
        return {
          type: 'select_text',
          data: {
            text: text || frameAnalysis.visibleText,
            description: description || 'Select text',
          },
        };
        
      case 'click':
        if (coordinates) {
          return {
            type: 'click_at',
            data: {
              x: coordinates.x,
              y: coordinates.y,
              description: description || 'Click at coordinates',
            },
          };
        }
        break;
        
      case 'shortcut':
        return {
          type: 'press_shortcut',
          data: {
            shortcut: shortcut,
            description: description || 'Press keyboard shortcut',
          },
        };
    }
    
    // Default: try to infer from description
    if (description) {
      if (description.toLowerCase().includes('copy')) {
        return {
          type: 'press_shortcut',
          data: {
            shortcut: process.platform === 'darwin' ? 'Meta+C' : 'Control+C',
            description: description,
          },
        };
      } else if (description.toLowerCase().includes('paste')) {
        return {
          type: 'press_shortcut',
          data: {
            shortcut: process.platform === 'darwin' ? 'Meta+V' : 'Control+V',
            description: description,
          },
        };
      } else if (description.toLowerCase().includes('type') && text) {
        return {
          type: 'type_text',
          data: {
            text: text,
            appName: application ? application.toLowerCase() : null,
          },
        };
      }
    }
    
    return null;
  }


  /**
   * Generates task description from action sequence
   * @param {Array} actionSequence - Sequence of actions
   * @returns {Object} Task name and description
   */
  generateTaskDescription(actionSequence) {
    if (actionSequence.length === 0) {
      return {
        name: 'Unknown Task',
        description: 'No actions detected in video',
      };
    }
    
    // Analyze action types and extract meaningful information
    const actionTypes = actionSequence.map(a => a.action.type);
    const uniqueTypes = [...new Set(actionTypes)];
    
    // Try to understand what the task is doing
    let taskName = 'Desktop Task';
    let taskDescription = `Task with ${actionSequence.length} actions`;
    
    // Detect common patterns
    const hasCopy = actionTypes.includes('press_shortcut') && 
                   actionSequence.some(a => a.action.data?.shortcut?.includes('C'));
    const hasPaste = actionTypes.includes('press_shortcut') && 
                    actionSequence.some(a => a.action.data?.shortcut?.includes('V'));
    const hasType = actionTypes.includes('type_text');
    const hasLaunch = actionTypes.includes('launch_app');
    
    // Extract app name
    const appAction = actionSequence.find(a => a.action.type === 'launch_app');
    const appName = appAction?.action.data?.appName || 'application';
    
    // Extract text being typed/pasted
    const textAction = actionSequence.find(a => a.action.type === 'type_text' && a.action.data?.text);
    const typedText = textAction?.action.data?.text;
    
    if (hasCopy && hasPaste && hasType) {
      taskName = `Copy and Paste to ${appName}`;
      taskDescription = `Copy text and paste it into ${appName}${typedText ? `: "${typedText.substring(0, 50)}..."` : ''}`;
    } else if (hasCopy && hasPaste) {
      taskName = `Copy and Paste`;
      taskDescription = `Copy text and paste it into ${appName}`;
    } else if (hasType) {
      taskName = `Type into ${appName}`;
      taskDescription = `Type text into ${appName}${typedText ? `: "${typedText.substring(0, 50)}..."` : ''}`;
    } else if (hasLaunch) {
      taskName = `Open ${appName}`;
      taskDescription = `Launch ${appName} and perform actions`;
    } else {
      // Generate name based on action types
      const actionNames = uniqueTypes.map(t => {
        const names = {
          'launch_app': 'Launch App',
          'type_text': 'Type Text',
          'press_shortcut': 'Keyboard Shortcut',
          'click_at': 'Click',
        };
        return names[t] || t;
      });
      taskName = actionNames.slice(0, 3).join(' → ');
      taskDescription = `Desktop automation: ${actionNames.join(', ')}`;
    }
    
    return { name: taskName, description: taskDescription };
  }

  /**
   * Cleans up extracted frames
   */
  async cleanupFrames() {
    try {
      if (existsSync(this.framesDir)) {
        const files = await readdir(this.framesDir);
        for (const file of files) {
          if (file.startsWith('frame_') && file.endsWith('.png')) {
            await unlink(join(this.framesDir, file));
          }
        }
      }
    } catch (error) {
      console.warn('Failed to cleanup frames:', error.message);
    }
  }
}

export default VideoAnalyzer;

