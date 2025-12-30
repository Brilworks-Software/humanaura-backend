import PythonBridge from './python-bridge.js';
import EventEmitter from 'events';
import { spawn } from 'child_process';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

/**
 * Python Agent Orchestrator
 * Manages the Python-based browser agent and streams updates to the frontend
 */
class PythonAgentOrchestrator extends EventEmitter {
  constructor(options = {}) {
    super();
    this.bridge = new PythonBridge({
      debug: options.debug || false,
      timeout: options.timeout || 300000 // 5 minutes default
    });
    this.currentAgent = null;
  }

  /**
   * Start a new agent task
   * @param {Object} params - Task parameters
   * @param {string} params.userId - User ID
   * @param {string} params.goal - User's goal/task
   * @param {Object} params.options - Agent options (headless, etc.)
   * @returns {Promise<Object>} Task result
   */
  async startTask(params) {
    const { userId, goal, options = {} } = params;

    if (!goal) {
      throw new Error('goal is required');
    }

    try {
      // Prepare input for Python agent
      const input = {
        userId: userId || null,
        goal: goal,
        options: {
          headless: options.headless !== undefined ? options.headless : false,
          ...options
        }
      };

      this.emit('task_started', { userId, goal });

      // Execute Python agent
      // Note: For long-running tasks, we need to handle streaming updates
      const result = await this.executeWithStreaming('agent', input);

      this.emit('task_completed', { result });

      return result;

    } catch (error) {
      this.emit('task_error', { error: error.message });
      throw error;
    }
  }

  /**
   * Execute Python script with streaming updates
   * @param {string} scriptName - Python script name
   * @param {Object} data - Input data
   * @returns {Promise<Object>} Final result
   */
  async executeWithStreaming(scriptName, data) {
    return new Promise((resolve, reject) => {
      const scriptPath = join(__dirname, '../../python-scripts', `${scriptName}.py`);
      const inputJson = JSON.stringify(data);

      // Spawn Python process
      this.currentProcess = spawn('python3', [scriptPath, inputJson], {
        env: { ...process.env, PYTHONUNBUFFERED: '1' },
        cwd: join(__dirname, '../../python-scripts')
      });
      
      const pythonProcess = this.currentProcess;

      let stdout = '';
      let stderr = '';
      let finalResult = null;
      
      // ... (rest of logic handles pythonProcess events) ...
      // But I need to preserve the event handlers logic, so I will replace the start and end of the method
      // Wait, replacement needs to match EXACT lines.
      
      // I will just replace the start of executeWithStreaming to assignment
      


      // Handle stdout (streaming updates + final result)
      pythonProcess.stdout.on('data', (data) => {
        const output = data.toString();
        stdout += output;

        // Try to parse each line as JSON (streaming updates)
        const lines = output.split('\n').filter(line => line.trim());
        
        for (const line of lines) {
          try {
            const update = JSON.parse(line);
            
            // Check if it's a streaming update or final result
            if (update.type) {
              // Streaming update - emit event
              this.emit('agent_update', update);
            } else if (update.success !== undefined) {
              // Final result
              finalResult = update;
            }
          } catch (e) {
            // Not JSON, might be debug output
            if (this.bridge.debug) {
              console.log('Python output:', line);
            }
          }
        }
      });

      // Handle stderr
      pythonProcess.stderr.on('data', (data) => {
        stderr += data.toString();
        if (this.bridge.debug) {
          console.warn('Python stderr:', data.toString());
        }
      });

      // Handle process exit
      pythonProcess.on('close', (code) => {
        if (code !== 0) {
          return reject(new Error(
            `Python agent exited with code ${code}\nStderr: ${stderr}`
          ));
        }

        if (finalResult) {
          if (finalResult.success) {
            resolve(finalResult);
          } else {
            reject(new Error(finalResult.error || 'Python agent failed'));
          }
        } else {
          // Try to parse last line of stdout as result
          try {
            const lines = stdout.trim().split('\n');
            const lastLine = lines[lines.length - 1];
            const result = JSON.parse(lastLine);
            resolve(result);
          } catch (e) {
            reject(new Error('Failed to parse Python agent result'));
          }
        }
      });

      // Handle process errors
      pythonProcess.on('error', (error) => {
        reject(new Error(`Failed to spawn Python process: ${error.message}`));
      });
    });
  }

  /**
   * Stop the current agent task
   */
  async stopTask() {
    if (this.currentProcess) {
      this.currentProcess.kill();
      this.currentProcess = null;
      this.emit('task_stopped', {});
      return true;
    }
    return false;
  }

  // Alias for compatibility
  async stop() {
    return this.stopTask();
  }
}

export default PythonAgentOrchestrator;
