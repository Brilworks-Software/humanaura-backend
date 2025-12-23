/**
 * Task Recorder
 * Stores and manages learned tasks from video recordings
 * Uses SQLite database for reliable storage
 */

import TaskDatabase from '../database/task-database.js';

class TaskRecorder {
  constructor() {
    this.db = new TaskDatabase();
  }

  /**
   * Saves a learned task
   * @param {Object} task - Learned task object
   * @returns {Promise<string>} Task ID
   */
  async saveTask(task) {
    try {
      const taskId = this.db.saveTask(task);
      console.log(`✓ Task saved: ${taskId} (${task.actionSequence?.length || 0} actions)`);
      return taskId;
    } catch (error) {
      console.error('Error saving task:', error);
      throw new Error(`Failed to save task: ${error.message}`);
    }
  }

  /**
   * Loads a learned task
   * @param {string} taskId - Task ID
   * @returns {Promise<Object>} Task object
   */
  async loadTask(taskId) {
    try {
      return this.db.loadTask(taskId);
    } catch (error) {
      throw new Error(`Failed to load task: ${error.message}`);
    }
  }

  /**
   * Lists all learned tasks
   * @returns {Promise<Array>} Array of task summaries
   */
  async listTasks() {
    try {
      return this.db.listTasks();
    } catch (error) {
      console.error('Error listing tasks:', error);
      return [];
    }
  }

  /**
   * Deletes a learned task
   * @param {string} taskId - Task ID
   * @returns {Promise<void>}
   */
  async deleteTask(taskId) {
    try {
      this.db.deleteTask(taskId);
    } catch (error) {
      throw new Error(`Failed to delete task: ${error.message}`);
    }
  }

  /**
   * Converts learned task to agent-executable format
   * @param {Object} task - Learned task
   * @returns {string} Natural language task description
   */
  taskToGoal(task) {
    // For desktop tasks, create a more descriptive goal
    const actions = task.actionSequence.map((actionItem, idx) => {
      const act = actionItem.action || actionItem;
      const data = act.data || {};
      
      switch (act.type) {
        case 'launch_app':
          return `Launch ${data.appName || 'application'}`;
        case 'type_text':
          return `Type "${data.text || ''}" into ${data.appName || 'application'}`;
        case 'press_shortcut':
          return `Press ${data.shortcut || 'keyboard shortcut'}`;
        case 'click_at':
          return `Click at coordinates (${data.x}, ${data.y})`;
        case 'select_text':
          return `Select text: "${data.text || ''}"`;
        case 'copy':
          return `Copy selected text`;
        case 'paste':
          return `Paste text`;
        default:
          return `Perform ${act.type} action`;
      }
    }).join(', then ');
    
    // Create a comprehensive goal description
    return `${task.description || task.name}. Execute the following steps: ${actions}`;
  }
}

export default TaskRecorder;

