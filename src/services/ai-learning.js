import { createClient } from '@supabase/supabase-js';

const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_ANON_KEY
);

/**
 * AI Learning System - Reinforcement Learning for Browser Automation
 * Learns from successes and failures to improve over time
 */
class AILearningSystem {
  constructor() {
    this.experiences = [];
    this.successPatterns = new Map();
    this.failurePatterns = new Map();
  }

  /**
   * Record experience (state, action, reward, next_state)
   */
  async recordExperience(experience) {
    const { state, action, reward, nextState, success } = experience;
    
    this.experiences.push({
      state,
      action,
      reward,
      nextState,
      success,
      timestamp: Date.now()
    });

    // Save to database
    await supabase.from('ai_experiences').insert({
      state: JSON.stringify(state),
      action: JSON.stringify(action),
      reward,
      next_state: JSON.stringify(nextState),
      success,
      created_at: new Date().toISOString()
    });

    // Update patterns
    if (success) {
      this.learnSuccessPattern(state, action);
    } else {
      this.learnFailurePattern(state, action);
    }
  }

  /**
   * Learn from successful action
   */
  learnSuccessPattern(state, action) {
    const key = this.getStateActionKey(state, action);
    const current = this.successPatterns.get(key) || { count: 0, reward: 0 };
    this.successPatterns.set(key, {
      count: current.count + 1,
      reward: current.reward + 1,
      state,
      action
    });
  }

  /**
   * Learn from failed action
   */
  learnFailurePattern(state, action) {
    const key = this.getStateActionKey(state, action);
    const current = this.failurePatterns.get(key) || { count: 0 };
    this.failurePatterns.set(key, {
      count: current.count + 1,
      state,
      action
    });
  }

  /**
   * Get best action for current state based on learned patterns
   */
  getBestAction(state, possibleActions) {
    let bestAction = null;
    let bestScore = -Infinity;

    for (const action of possibleActions) {
      const key = this.getStateActionKey(state, action);
      const successPattern = this.successPatterns.get(key);
      const failurePattern = this.failurePatterns.get(key);

      const successCount = successPattern?.count || 0;
      const failureCount = failurePattern?.count || 0;
      const totalCount = successCount + failureCount;

      // Calculate score: success rate + exploration bonus
      const successRate = totalCount > 0 ? successCount / totalCount : 0.5;
      const explorationBonus = totalCount > 0 ? 1 / Math.sqrt(totalCount) : 1;
      const score = successRate + 0.1 * explorationBonus;

      if (score > bestScore) {
        bestScore = score;
        bestAction = action;
      }
    }

    return { action: bestAction, confidence: bestScore };
  }

  /**
   * Generate state-action key for pattern matching
   */
  getStateActionKey(state, action) {
    const stateKey = `${state.url}_${state.pageType}_${state.goal}`;
    const actionKey = `${action.type}_${action.selector || action.text}`;
    return `${stateKey}__${actionKey}`;
  }

  /**
   * Load learned patterns from database
   */
  async loadLearnedPatterns() {
    const { data, error } = await supabase
      .from('ai_experiences')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(1000);

    if (error) {
      console.error('Failed to load patterns:', error);
      return;
    }

    for (const exp of data) {
      const state = JSON.parse(exp.state);
      const action = JSON.parse(exp.action);
      
      if (exp.success) {
        this.learnSuccessPattern(state, action);
      } else {
        this.learnFailurePattern(state, action);
      }
    }

    console.log(`✅ Loaded ${data.length} experiences from database`);
  }

  /**
   * Get learning statistics
   */
  getStats() {
    return {
      totalExperiences: this.experiences.length,
      successPatterns: this.successPatterns.size,
      failurePatterns: this.failurePatterns.size,
      successRate: this.calculateSuccessRate()
    };
  }

  calculateSuccessRate() {
    if (this.experiences.length === 0) return 0;
    const successes = this.experiences.filter(e => e.success).length;
    return (successes / this.experiences.length) * 100;
  }
}

export default AILearningSystem;
