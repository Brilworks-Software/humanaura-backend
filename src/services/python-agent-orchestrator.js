import PythonBridge from './python-bridge.js';
import EventEmitter from 'events';
import { spawn } from 'child_process';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import { existsSync } from 'fs';
import { createClient } from '@supabase/supabase-js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

// Lazy-load Supabase client to ensure env vars are loaded first
let supabase = null;
function getSupabase() {
  if (!supabase && process.env.SUPABASE_URL && process.env.SUPABASE_ANON_KEY) {
    supabase = createClient(
      process.env.SUPABASE_URL,
      process.env.SUPABASE_ANON_KEY
    );
  }
  return supabase;
}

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
   * @param {string} params.sessionId - Session ID for tracking
   * @param {Object} params.options - Agent options (headless, etc.)
   * @returns {Promise<Object>} Task result
   */
  async startTask(params) {
    const { userId, goal, sessionId, options = {} } = params;

    if (!goal) {
      throw new Error('goal is required');
    }

    try {
      // Fetch all credentials for the user from Supabase
      let credentialsData = {};
      if (userId) {
        try {
          const supabaseClient = getSupabase();
          if (supabaseClient) {
            const { data, error } = await supabaseClient
              .from('saved_sessions')
              .select('domain, email, password')
              .eq('user_id', userId);
            
            if (!error && data) {
              // Convert array to object: { "domain.com": { email, password }, ... }
              credentialsData = data.reduce((acc, cred) => {
                acc[cred.domain] = {
                  email: cred.email,
                  password: cred.password
                };
                return acc;
              }, {});
              console.log(`📋 Loaded ${Object.keys(credentialsData).length} credential(s) for user ${userId}`);
            }
          }
        } catch (error) {
          console.warn('⚠️ Failed to load credentials from Supabase:', error.message);
        }
      }

      // Prepare input for Python agent
      const input = {
        userId: userId || null,
        goal: goal,
        options: {
          // Always use headless in production or if explicitly set
          headless: process.env.NODE_ENV === 'production' || options.headless !== undefined ? 
                    (process.env.NODE_ENV === 'production' ? true : options.headless) : 
                    false,
          sessionId: sessionId,  // Pass sessionId for screenshot file naming
          credentials: credentialsData,  // Pass credentials to Python agent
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

      // Determine Python executable path (prefer venv)
      const pythonScriptsDir = join(__dirname, '../../python-scripts');
      const venvPython = join(pythonScriptsDir, 'venv', 'bin', 'python');
      const rootVenvPython = join(__dirname, '../../.venv', 'bin', 'python');
      
      // Check which venv exists and use it
      let pythonExecutable = 'python3'; // fallback
      if (existsSync(venvPython)) {
        pythonExecutable = venvPython;
      } else if (existsSync(rootVenvPython)) {
        pythonExecutable = rootVenvPython;
      }

      // Spawn Python process
      this.currentProcess = spawn(pythonExecutable, [scriptPath, inputJson], {
        env: { ...process.env, PYTHONUNBUFFERED: '1' },
        cwd: pythonScriptsDir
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
