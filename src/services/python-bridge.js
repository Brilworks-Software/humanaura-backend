import { spawn } from 'child_process';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

/**
 * Python Bridge Service
 * Enables executing Python scripts from Node.js with JSON communication
 */
class PythonBridge {
  constructor(options = {}) {
    this.pythonPath = options.pythonPath || 'python3';
    this.scriptsDir = options.scriptsDir || join(__dirname, '../../python-scripts');
    this.timeout = options.timeout || 30000; // 30 seconds default
    this.debug = options.debug || false;
  }

  /**
   * Execute a Python script with arguments
   * @param {string} scriptName - Name of the Python script (without .py extension)
   * @param {Object} data - Data to pass to the Python script
   * @param {Object} options - Execution options (timeout, env, etc.)
   * @returns {Promise<Object>} Parsed JSON response from Python
   */
  async execute(scriptName, data = {}, options = {}) {
    const scriptPath = join(this.scriptsDir, `${scriptName}.py`);
    const timeout = options.timeout || this.timeout;

    return new Promise((resolve, reject) => {
      const startTime = Date.now();
      
      // Prepare input data as JSON string
      const inputJson = JSON.stringify(data);
      
      if (this.debug) {
        console.log(`🐍 Executing Python script: ${scriptName}`);
        console.log(`📥 Input:`, inputJson.substring(0, 200));
      }

      // Spawn Python process
      const pythonProcess = spawn(this.pythonPath, [scriptPath, inputJson], {
        env: { ...process.env, PYTHONUNBUFFERED: '1' },
        cwd: this.scriptsDir
      });

      let stdout = '';
      let stderr = '';
      let timedOut = false;

      // Set timeout
      const timeoutId = setTimeout(() => {
        timedOut = true;
        pythonProcess.kill('SIGTERM');
        reject(new Error(`Python script ${scriptName} timed out after ${timeout}ms`));
      }, timeout);

      // Collect stdout
      pythonProcess.stdout.on('data', (data) => {
        stdout += data.toString();
      });

      // Collect stderr
      pythonProcess.stderr.on('data', (data) => {
        stderr += data.toString();
        if (this.debug) {
          console.warn(`🐍 Python stderr:`, data.toString());
        }
      });

      // Handle process exit
      pythonProcess.on('close', (code) => {
        clearTimeout(timeoutId);
        
        if (timedOut) {
          return; // Already rejected
        }

        const duration = Date.now() - startTime;
        
        if (this.debug) {
          console.log(`🐍 Python script completed in ${duration}ms with code ${code}`);
          console.log(`📤 Output:`, stdout.substring(0, 200));
        }

        if (code !== 0) {
          return reject(new Error(
            `Python script ${scriptName} exited with code ${code}\nStderr: ${stderr}\nStdout: ${stdout}`
          ));
        }

        try {
          // Parse JSON response
          const result = JSON.parse(stdout.trim());
          
          // Check for Python-side errors
          if (result.success === false) {
            return reject(new Error(result.error || 'Python script reported failure'));
          }

          resolve(result);
        } catch (parseError) {
          reject(new Error(
            `Failed to parse Python output as JSON: ${parseError.message}\nOutput: ${stdout}`
          ));
        }
      });

      // Handle process errors
      pythonProcess.on('error', (error) => {
        clearTimeout(timeoutId);
        reject(new Error(`Failed to spawn Python process: ${error.message}`));
      });
    });
  }

  /**
   * Execute a Python script with file input
   * @param {string} scriptName - Name of the Python script
   * @param {string} filePath - Path to input file
   * @param {Object} options - Additional options
   * @returns {Promise<Object>} Parsed JSON response
   */
  async executeWithFile(scriptName, filePath, options = {}) {
    return this.execute(scriptName, { file_path: filePath, ...options });
  }

  /**
   * Check if Python is available
   * @returns {Promise<boolean>} True if Python is available
   */
  async checkPython() {
    try {
      const result = await this.execute('_health_check', {});
      return result.success === true;
    } catch (error) {
      console.error('Python health check failed:', error.message);
      return false;
    }
  }
}

export default PythonBridge;
