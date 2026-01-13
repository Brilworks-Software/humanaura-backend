import BrowserAgent from './browser-agent.js';
import EventEmitter from 'events';


/**
 * Agent Orchestrator (JavaScript-based)
 * Manages the JavaScript browser agent and streams updates to the frontend
 */
class PythonAgentOrchestrator extends EventEmitter {
  constructor(options = {}) {
    super();
    this.debug = options.debug || false;
    this.timeout = options.timeout || 300000; // 5 minutes default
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
      // No credentials storage - simplified version
      const credentialsData = {};
      console.log(`📋 Loaded 0 credential(s) for user ${userId || 'none'}`);

      // Prepare options for JavaScript agent
      const agentOptions = {
        // Always use headless in production or if explicitly set
        headless: process.env.NODE_ENV === 'production' || options.headless !== undefined ? 
                  (process.env.NODE_ENV === 'production' ? true : options.headless) : 
                  false,
        sessionId: sessionId,
        credentials: credentialsData,
        ...options
      };

      this.emit('task_started', { userId, goal });

      // Execute JavaScript agent
      const result = await this.executeWithStreaming(userId, goal, agentOptions);

      this.emit('task_completed', { result });

      return result;

    } catch (error) {
      this.emit('task_error', { error: error.message });
      throw error;
    }
  }

  /**
   * Execute JavaScript agent with streaming updates
   * @param {string} userId - User ID
   * @param {string} goal - Task goal
   * @param {Object} options - Agent options
   * @returns {Promise<Object>} Final result
   */
  async executeWithStreaming(userId, goal, options) {
    return new Promise((resolve, reject) => {
      // Create JavaScript agent
      const agent = new BrowserAgent(userId, goal, options);
      this.currentAgent = agent;

      let finalResult = null;

      // Listen to agent updates and forward them
      agent.on('update', (update) => {
        // Emit to external listeners
        this.emit('agent_update', update);
        
        // Check for final result
        if (update.type === 'task_completed') {
          finalResult = update.result;
        }
      });

      // Run the agent
      agent.run()
        .then((result) => {
          this.currentAgent = null;
          resolve(result);
        })
        .catch((error) => {
          this.currentAgent = null;
          reject(error);
        });
    });
  }

  /**
   * Stop the current agent task
   */
  async stopTask() {
    if (this.currentAgent) {
      // The agent will clean up in its finally block
      this.currentAgent = null;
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
