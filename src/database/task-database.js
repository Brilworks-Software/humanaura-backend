/**
 * Task Database
 * Supabase-based storage for learned tasks
 */

import { supabase } from '../config/supabase.js';

class TaskDatabase {
  constructor() {
    // No initialization needed for Supabase
  }

  /**
   * Save a learned task
   * @param {Object} task - Task object
   * @returns {string} Task ID
   */
  async saveTask(task) {
    const taskId = task.id || `task_${Date.now()}`;
    const now = new Date().toISOString();
    
    const { data, error } = await supabase
      .from('learned_tasks')
      .upsert([{
        id: taskId,
        name: task.name || 'Unnamed Task',
        description: task.description || '',
        action_sequence: task.actionSequence || [],
        frame_count: task.frameCount || 0,
        video_path: task.videoPath || '',
        created_at: task.createdAt || now,
        updated_at: now
      }])
      .select()
      .single();
    
    if (error) throw error;
    
    console.log(`✓ Task saved to database: ${taskId}`);
    return taskId;
  }

  /**
   * Load a task by ID
   * @param {string} taskId - Task ID
   * @returns {Object} Task object
   */
  async loadTask(taskId) {
    const { data, error } = await supabase
      .from('learned_tasks')
      .select('*')
      .eq('id', taskId)
      .single();
    
    if (error || !data) {
      throw new Error(`Task ${taskId} not found`);
    }
    
    return {
      id: data.id,
      name: data.name,
      description: data.description,
      actionSequence: data.action_sequence || [],
      frameCount: data.frame_count,
      videoPath: data.video_path,
      createdAt: data.created_at,
      updatedAt: data.updated_at,
    };
  }

  /**
   * List all tasks
   * @returns {Array} Array of task summaries
   */
  async listTasks() {
    const { data, error } = await supabase
      .from('learned_tasks')
      .select('id, name, description, action_sequence, created_at')
      .order('created_at', { ascending: false });
    
    if (error) throw error;
    
    return (data || []).map(row => ({
      id: row.id,
      name: row.name,
      description: row.description,
      actionCount: (row.action_sequence || []).length,
      createdAt: row.created_at,
    }));
  }

  /**
   * Delete a task
   * @param {string} taskId - Task ID
   */
  async deleteTask(taskId) {
    const { error } = await supabase
      .from('learned_tasks')
      .delete()
      .eq('id', taskId);
    
    if (error) {
      throw new Error(`Task ${taskId} not found`);
    }
    
    console.log(`✓ Task deleted from database: ${taskId}`);
  }

  /**
   * Close database connection (no-op for Supabase)
   */
  close() {
    // No cleanup needed for Supabase
  }
}

export default TaskDatabase;

