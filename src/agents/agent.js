import GeminiClient from '../services/gemini.js';
import BrowserController from '../services/browser.js';
import DesktopController from '../controllers/desktop-controller.js';
import ResearchSynthesizer from '../services/research-synthesizer.js';
import AILearningSystem from '../services/ai-learning.js';

/**
 * Main agent implementing ReAct pattern
 * Thought → Action → Observation loop
 * Supports real-time updates via callback
 */
class BrowserAgent {
  constructor(updateCallback = null, useVision = false, userId = null) {
    this.gemini = new GeminiClient();
    this.browser = new BrowserController(userId);
    this.desktop = new DesktopController();
    this.researchSynthesizer = new ResearchSynthesizer();
    this.aiLearning = new AILearningSystem();
    this.updateCallback = updateCallback;
    this.actionHistory = [];
    this.maxIterations = 50; // Prevent infinite loops
    this.currentIteration = 0;
    this.consecutiveErrors = 0; // Track consecutive errors
    this.lastActions = []; // Track recent actions for loop detection
    this.updateCallback = updateCallback; // Callback for real-time updates
    this.isStopped = false;
    this.status = 'idle';
    this.useVision = useVision; // Vision as fallback only (DOM is default)
    this.extractedContent = null; // Store extracted content for later use
    this.scrapedData = null; // Store scraped data for display
    this.userId = userId; // Store userId for credential lookup
  }

  /**
   * Send update to callback if available
   */
  sendUpdate(type, data) {
    if (this.updateCallback) {
      this.updateCallback({
        type,
        iteration: this.currentIteration,
        ...data,
      });
    }
  }

  /**
   * Stop agent execution
   */
  async stop() {
    this.isStopped = true;
    this.status = 'stopping';
    this.sendUpdate('agent_stopping', {});
    if (this.browser) {
      await this.browser.close();
    }
    this.status = 'stopped';
    this.sendUpdate('agent_stopped', {});
  }

  /**
   * Get current agent status
   */
  getStatus() {
    return {
      status: this.status,
      iteration: this.currentIteration,
      maxIterations: this.maxIterations,
      consecutiveErrors: this.consecutiveErrors,
      actionHistoryLength: this.actionHistory.length,
    };
  }

  /**
   * Executes the agent loop to accomplish a goal
   * @param {string} goal - User's natural language goal
   * @returns {Promise<string>} Final result message
   */
  async execute(goal) {
    this.status = 'running';
    this.isStopped = false;
    this.currentIteration = 0;
    this.actionHistory = [];
    this.consecutiveErrors = 0;
    this.lastActions = [];

    this.sendUpdate('goal_received', { goal });

    try {
      // Launch browser (reuse existing if available)
      this.sendUpdate('browser_launching', {});
      await this.browser.launch(true);
      this.sendUpdate('browser_launched', {});
      
      // Load learned patterns
      await this.aiLearning.loadLearnedPatterns();
      const stats = this.aiLearning.getStats();
      this.sendUpdate('ai_learning_loaded', { 
        message: `🧠 AI loaded ${stats.totalExperiences} past experiences (${stats.successRate.toFixed(1)}% success rate)` 
      });
      
      // Start screenshot streaming for live preview
      this.startScreenshotStreaming();
      
      // DOM-based is default (faster, more accurate)
      this.sendUpdate('dom_mode_enabled', { message: 'DOM-based mode enabled - using HTML structure analysis (faster & more accurate)' });
      
      // Vision as optional fallback
      if (this.useVision) {
        this.browser.setVisionMode(true);
        this.sendUpdate('vision_fallback_enabled', { message: 'Vision fallback enabled - will use if DOM fails' });
      }

      // Main agent loop - Enhanced for complex task handling
      while (this.currentIteration < this.maxIterations && !this.isStopped) {
        this.currentIteration++;

        this.sendUpdate('iteration_start', {
          iteration: this.currentIteration,
        });

        // Get current state - DOM-based approach (faster, more accurate)
        const url = await this.browser.getCurrentUrl();
        
        // Check for CAPTCHA/robot detection page
        const isCaptcha = await this.browser.isCaptchaPage();
        if (isCaptcha) {
          console.warn('🚫 CAPTCHA/Robot detection page detected. Attempting to handle...');
          this.sendUpdate('captcha_detected', {
            message: 'CAPTCHA/Robot detection page detected. Trying alternative approach...',
            url: url
          });
          
          // Try to wait a bit and retry, or suggest alternative
          await this.browser.page.waitForTimeout(3000);
          
          // Check if still on CAPTCHA page
          const stillCaptcha = await this.browser.isCaptchaPage();
          if (stillCaptcha) {
            // Suggest using research mode instead or inform user
            this.sendUpdate('captcha_blocked', {
              message: 'Unable to proceed due to CAPTCHA/robot detection. Consider using research mode or trying again later.',
              suggestion: 'Try using research mode instead, or wait a few minutes before retrying.'
            });
            
            // For research tasks, suggest using research_and_synthesize instead
            if (goal.toLowerCase().includes('research') || goal.toLowerCase().includes('search')) {
              this.sendUpdate('suggest_research_mode', {
                message: 'Switching to research mode to avoid CAPTCHA...'
              });
              
              // Use research mode instead
              const synthesizedResponse = await this.performResearchAndSynthesize(goal, {});
              this.sendUpdate('research_complete', {
                result: synthesizedResponse,
                query: goal
              });
              this.status = 'completed';
              return synthesizedResponse;
            }
            
            // For other tasks, return error
            this.status = 'error';
            throw new Error('CAPTCHA/Robot detection page is blocking access. Please try again later or use a different approach.');
          }
        }
        
        const pageText = await this.browser.getPageText();
        
        // Skip if CAPTCHA detected in page text
        if (pageText.includes('CAPTCHA_PAGE_DETECTED')) {
          // Already handled above, but double-check
          if (goal.toLowerCase().includes('research') || goal.toLowerCase().includes('search')) {
            const synthesizedResponse = await this.performResearchAndSynthesize(goal, {});
            this.sendUpdate('research_complete', {
              result: synthesizedResponse,
              query: goal
            });
            this.status = 'completed';
            return synthesizedResponse;
          }
          throw new Error('CAPTCHA page detected. Cannot proceed with browser automation.');
        }
        
        // Get scanned elements from visual scanner
        let scannedElements = [];
        if (this.browser.visualScanner) {
          scannedElements = this.browser.visualScanner.scannedElements || [];
        }
        
        // Get rich DOM structure with selectors (key difference from vision)
        let domStructure = '';
        try {
          domStructure = await this.browser.domInspector.getFormattedDOMInfo();
        } catch (e) {
          console.warn('DOM inspection failed, using text only:', e.message);
        }
        
        // Enhanced context for complex task handling
        // Analyze goal complexity and provide better context
        const goalComplexity = this.analyzeGoalComplexity(goal);
        const taskProgress = this.analyzeTaskProgress(goal, this.actionHistory);

        // Build context for agent - DOM-based
        // Check which desktop apps are already open
        const openApps = this.desktop && this.desktop.apps ? Array.from(this.desktop.apps.keys()) : [];
        
        const context = {
          goal,
          url,
          pageText: pageText.substring(0, 5000), // Increased for better context
          domStructure: domStructure.substring(0, 8000), // Rich DOM info with selectors
          actionHistory: this.actionHistory.slice(-10), // Last 10 actions for context
          extractedContent: this.extractedContent ? this.extractedContent.substring(0, 5000) : null, // Include extracted content if available
          openApps: openApps, // Include list of already-open desktop apps
          // Enhanced context for complex task handling
          goalComplexity: goalComplexity,
          taskProgress: taskProgress,
          recentErrors: this.actionHistory.filter(a => !a.success).slice(-3), // Recent errors for learning
          consecutiveErrors: this.consecutiveErrors,
        };

        // THOUGHT: Agent decides next action using DOM analysis
        this.sendUpdate('thinking', {});
        let decision;
        
        try {
          // DOM-based decision (default - faster and more accurate)
          this.sendUpdate('dom_analyzing', { message: '🔍 Analyzing DOM structure...' });
          decision = await this.gemini.decideNextActionWithDOM(context);
          this.sendUpdate('dom_decision', { 
            thought: decision.thought,
            action: decision.action.type 
          });
        } catch (e) {
          // Fallback to vision if DOM fails and vision is enabled
          if (this.useVision && this.browser.visionProvider) {
            console.warn('DOM analysis failed, falling back to vision:', e.message);
            this.sendUpdate('vision_fallback', { message: '⚠️ DOM failed, using vision fallback...' });
            decision = await this.browser.getVisionDecision({
              goal,
              url,
              actionHistory: this.actionHistory
            });
          } else {
            // Fallback to simple text-based if no vision
            decision = await this.gemini.decideNextAction({
              goal,
              url,
              pageText: pageText.substring(0, 5000),
              actionHistory: this.actionHistory
            });
          }
        }
        
        this.sendUpdate('thought', {
          thought: decision.thought,
          action: decision.action.type,
          actionData: decision.action.data,
        });

        // Check if task is complete
        if (decision.action.type === 'finish') {
          const message = decision.action.data?.message || 'Task completed';
          
          // If we have scraped data, send it in a special format
          if (this.scrapedData) {
            this.sendUpdate('scrape_complete', {
              data: this.scrapedData,
              message: message
            });
            // Don't send task_completed - scrape_complete will handle display
          } else {
            this.sendUpdate('task_completed', { message });
          }
          
          this.status = 'completed';
          return message;
        }

        // Check if this is a research/synthesis task
        if (decision.action.type === 'research_and_synthesize') {
          const synthesizedResponse = await this.performResearchAndSynthesize(goal, decision.action.data);
          
          // Store the research response as extracted content for later use
          this.extractedContent = synthesizedResponse;
          
          this.sendUpdate('research_complete', { 
            result: synthesizedResponse,
            query: goal
          });
          
          // Check if goal requires additional actions (e.g., "write in notes", "save to file")
          const requiresAdditionalActions = goal.toLowerCase().includes('write') || 
                                          goal.toLowerCase().includes('save') ||
                                          goal.toLowerCase().includes('notes') ||
                                          goal.toLowerCase().includes('desktop app') ||
                                          goal.toLowerCase().includes('mark down');
          
          if (requiresAdditionalActions) {
            // Continue the loop - agent will decide next action (e.g., launch_app, type_text)
            this.sendUpdate('research_continue', {
              message: 'Research complete. Continuing to write to notes app...'
            });
            // Don't return - continue to next iteration
          } else {
            // No additional actions needed, complete the task
            this.status = 'completed';
            return synthesizedResponse;
          }
          
          // Skip the normal action execution for research
          continue;
        }

        // ACTION: Execute the action
        this.sendUpdate('action_executing', {
          actionType: decision.action.type,
          actionData: decision.action.data,
        });

        // Execute action - DOM-based uses standard selectors (more reliable)
        // Check if this is a desktop action
        let observation;
        const desktopActions = ['launch_app', 'type_text', 'press_shortcut', 'click_at', 'write_code', 'create_folder', 'create_files', 'replicate_website', 'close_app'];
        
        if (desktopActions.includes(decision.action.type)) {
          // Desktop application action
          
          // If type_text but no text provided, use extracted content
          if (decision.action.type === 'type_text' && !decision.action.data?.text && this.extractedContent) {
            decision.action.data = {
              ...decision.action.data,
              text: this.extractedContent,
              options: { appName: 'notes' }
            };
          }
          
          observation = await this.desktop.executeAction(decision.action);
          
          // If typing into Notes and we have extracted content, mark task as complete
          const goalLower = goal.toLowerCase();
          const isWritingTask = goalLower.includes('write') || 
                                goalLower.includes('mark down') ||
                                goalLower.includes('notes') || 
                                goalLower.includes('desktop app');
          
          if (decision.action.type === 'type_text' && isWritingTask && !observation.toLowerCase().includes('error')) {
            this.status = 'completed';
            this.sendUpdate('task_completed', { message: 'Content written to Notes app successfully' });
            break;
          }
        } else if (decision.action.type === 'vision_click' || decision.action.type === 'vision_type' || decision.action.type === 'vision_scroll') {
          // Vision action (from fallback)
          observation = await this.browser.executeVisionAction(decision.action);
        } else {
          // DOM-based action (default - uses CSS selectors)
          // Add human-like delay before actions to avoid detection
          if (decision.action.type !== 'wait') {
            await new Promise(resolve => setTimeout(resolve, 500 + Math.random() * 1000)); // 500-1500ms random delay
          }
          
          observation = await this.browser.executeAction(decision.action);
          
          // Add delay after action to appear more human-like
          await new Promise(resolve => setTimeout(resolve, 300 + Math.random() * 500)); // 300-800ms random delay
          
          // Check if action resulted in CAPTCHA page
          if (observation && observation.includes('CAPTCHA_BLOCKED')) {
            console.warn('🚫 CAPTCHA detected after action execution');
            this.sendUpdate('captcha_blocked', {
              message: 'CAPTCHA page detected. Cannot proceed with browser automation.',
              suggestion: 'For research tasks, consider using research mode instead.'
            });
            
            // For research tasks, automatically switch to research mode
            if (goal.toLowerCase().includes('research') || goal.toLowerCase().includes('search')) {
              this.sendUpdate('switching_to_research_mode', {
                message: 'Switching to research mode to avoid CAPTCHA...'
              });
              
              const synthesizedResponse = await this.performResearchAndSynthesize(goal, {});
              this.sendUpdate('research_complete', {
                result: synthesizedResponse,
                query: goal
              });
              this.status = 'completed';
              return synthesizedResponse;
            }
            
            // For other tasks, throw error
            this.status = 'error';
            throw new Error('CAPTCHA page is blocking access. Please try again later or use a different approach.');
          }
          
          // Store extracted content for later use (e.g., writing to notes app)
          if (decision.action.type === 'extract') {
            this.extractedContent = observation;
            this.sendUpdate('content_extracted', {
              contentLength: observation.length,
              preview: observation.substring(0, 200)
            });
          }
          
          // Store scraped data and send special update for display
          if (decision.action.type === 'scrape') {
            // Try to parse scraped data from observation
            try {
              // Try multiple patterns to extract JSON
              let scrapedData = null;
              
              // Pattern 1: "Scraped data:\n{...}"
              let match = observation.match(/Scraped data:\s*(\{[\s\S]*\})/);
              if (match) {
                scrapedData = JSON.parse(match[1]);
              } else {
                // Pattern 2: Just find JSON object at the start
                match = observation.match(/^(\{[\s\S]*\})/);
                if (match) {
                  scrapedData = JSON.parse(match[1]);
                } else {
                  // Pattern 3: Find JSON anywhere in the string
                  match = observation.match(/\{[\s\S]*\}/);
                  if (match) {
                    scrapedData = JSON.parse(match[0]);
                  }
                }
              }
              
              if (scrapedData) {
                this.scrapedData = scrapedData;
                
                // Format scraped data for display and notes
                let formattedData = '';
                
                // Handle YouTube channels specifically
                if (scrapedData.channels && Array.isArray(scrapedData.channels)) {
                  // Filter channels by criteria if specified in goal
                  let filteredChannels = scrapedData.channels;
                  
                  // Check if goal mentions subscriber/view criteria
                  const goalLower = goal.toLowerCase();
                  if (goalLower.includes('10k') || goalLower.includes('10,000') || goalLower.includes('10000')) {
                    // Filter by subscriber count (approximate)
                    filteredChannels = filteredChannels.filter(ch => {
                      const subs = (ch.subscribers || '').toLowerCase();
                      return subs.includes('k') || subs.includes('thousand') || 
                             (parseInt(subs.replace(/[^0-9]/g, '')) >= 10000);
                    });
                  }
                  
                  if (goalLower.includes('20k') || goalLower.includes('20,000') || goalLower.includes('20000')) {
                    // Filter by view count (approximate)
                    filteredChannels = filteredChannels.filter(ch => {
                      const views = (ch.views || '').toLowerCase();
                      return views.includes('k') || views.includes('thousand') ||
                             (parseInt(views.replace(/[^0-9]/g, '')) >= 20000);
                    });
                  }
                  
                  // Format as list of channel names
                  const channelNames = filteredChannels
                    .filter(ch => ch.name && ch.name.length > 0)
                    .map((ch, idx) => `${idx + 1}. ${ch.name}${ch.subscribers ? ` (${ch.subscribers})` : ''}${ch.views ? ` - ${ch.views} views` : ''}`)
                    .join('\n');
                  
                  formattedData = `AI-Related YouTube Channels:\n\n${channelNames}\n\n`;
                  
                  // Store formatted list for writing to notes
                  this.extractedContent = formattedData;
                  
                  this.sendUpdate('scrape_complete', {
                    data: scrapedData,
                    formatted: formattedData,
                    message: `Found ${filteredChannels.length} channels matching criteria`
                  });
                } else {
                  // Other types of scraped data
                  formattedData = JSON.stringify(scrapedData, null, 2);
                  this.extractedContent = formattedData;
                  
                  this.sendUpdate('scrape_complete', {
                    data: scrapedData,
                    formatted: formattedData,
                    message: observation
                  });
                }
              } else {
                // No JSON found, store as raw text
                this.scrapedData = { raw: observation, text: observation };
                this.extractedContent = observation;
                this.sendUpdate('scrape_complete', {
                  data: { raw: observation, text: observation },
                  message: observation
                });
              }
            } catch (e) {
              // If parsing fails, store as raw text
              console.warn('Failed to parse scraped data:', e.message);
              this.scrapedData = { raw: observation, text: observation, error: e.message };
              this.sendUpdate('scrape_complete', {
                data: { raw: observation, text: observation, error: e.message },
                message: observation
              });
            }
          }
        }

        // OBSERVATION: Record what happened
        this.sendUpdate('observation', {
          observation,
          url,
        });

        // Record experience for AI learning
        const isError = observation.toLowerCase().includes('error') || 
                       observation.toLowerCase().includes('timeout') ||
                       observation.toLowerCase().includes('not found');
        
        const currentState = {
          url,
          pageType: url.includes('google.com/search') ? 'search' : url.includes('youtube.com') ? 'video' : 'general',
          goal: goal.substring(0, 100),
          elementsCount: scannedElements.length
        };
        
        await this.aiLearning.recordExperience({
          state: currentState,
          action: decision.action,
          reward: isError ? -1 : 1,
          nextState: currentState,
          success: !isError
        });

        // Check if task is complete after type_text action
        if (decision.action.type === 'type_text') {
          const goalLower = goal.toLowerCase();
          const isWritingTask = goalLower.includes('write') || 
                                goalLower.includes('mark down') ||
                                goalLower.includes('notes') || 
                                goalLower.includes('desktop app') || 
                                goalLower.includes('notepad');
          
          // If this was a writing task and typing succeeded, complete the task
          if (isWritingTask && !observation.toLowerCase().includes('error') && !observation.toLowerCase().includes('failed')) {
            this.sendUpdate('task_completed', { 
              message: `Successfully wrote content to notes app` 
            });
            this.status = 'completed';
            return `Task completed: Content written to notes app`;
          }
        }

        // Check if action failed
        if (isError) {
          this.consecutiveErrors++;
          this.sendUpdate('action_error', {
            error: observation,
            consecutiveErrors: this.consecutiveErrors,
          });
          
          if (this.consecutiveErrors >= 3) {
            this.sendUpdate('too_many_errors', {});
          }
        } else {
          this.consecutiveErrors = 0; // Reset on success
        }

        // Store action in history
        const actionRecord = {
          type: decision.action.type,
          selector: decision.action.data?.selector,
          value: decision.action.data?.value,
          url: decision.action.data?.url,
          appName: decision.action.data?.appName, // Include appName for desktop actions
          timestamp: new Date().toISOString(),
          success: !isError,
        };
        this.actionHistory.push(actionRecord);

        // Track last 5 actions for loop detection
        this.lastActions.push({
          type: decision.action.type,
          selector: decision.action.data?.selector,
          value: decision.action.data?.value,
          appName: decision.action.data?.appName, // Include appName for better loop detection
        });
        if (this.lastActions.length > 5) {
          this.lastActions.shift();
        }

        // Check for loops (same action repeating)
        if (this.isInLoop()) {
          this.sendUpdate('loop_detected', {});
          
          // Special handling for launch_app loops - app is already launched, move to typing
          if (decision.action.type === 'launch_app') {
            const appName = decision.action.data?.appName || 'notes';
            const isAppOpen = this.desktop && this.desktop.apps && this.desktop.apps.has(appName);
            
            if (isAppOpen) {
              this.sendUpdate('loop_help', { 
                message: `⚠️ App "${appName}" is already launched! Moving to type_text action...` 
              });
              
              // Force move to type_text action
              if (this.extractedContent) {
                const typeAction = {
                  type: 'type_text',
                  data: {
                    text: this.extractedContent,
                    options: { appName: appName }
                  }
                };
                
                this.sendUpdate('action_executing', {
                  actionType: 'type_text',
                  actionData: typeAction.data,
                });
                
                try {
                  const typeObservation = await this.desktop.executeAction(typeAction);
                  this.sendUpdate('observation', {
                    observation: typeObservation,
                    url: await this.browser.getCurrentUrl().catch(() => 'desktop'),
                  });
                  
                  // Mark as successful
                  this.actionHistory.push({
                    type: 'type_text',
                    timestamp: new Date().toISOString(),
                    success: true,
                  });
                  
                  // Check if goal is complete (e.g., "write in notes" - we've written, so finish)
                  const goalLower = goal.toLowerCase();
                  const isWritingTask = goalLower.includes('write') && 
                                        (goalLower.includes('notes') || goalLower.includes('desktop app'));
                  
                  if (isWritingTask && !typeObservation.toLowerCase().includes('error')) {
                    // Task is complete - we've written to notes
                    this.sendUpdate('task_completed', { 
                      message: `Successfully wrote content to ${appName} app` 
                    });
                    this.status = 'completed';
                    return `Task completed: Content written to ${appName} app`;
                  }
                  
                  // Clear the loop by resetting lastActions
                  this.lastActions = [];
                  
                  // Continue to next iteration (might finish or do more)
                  continue;
                } catch (typeError) {
                  this.sendUpdate('action_error', {
                    error: `Failed to type text: ${typeError.message}`,
                  });
                }
              }
            }
          }
          
          // Special handling for type_text loops - content already typed, finish task
          if (decision.action.type === 'type_text') {
            const goalLower = goal.toLowerCase();
            const isWritingTask = goalLower.includes('write') && 
                                  (goalLower.includes('notes') || goalLower.includes('desktop app') || goalLower.includes('notepad'));
            
            if (isWritingTask && this.extractedContent) {
              this.sendUpdate('loop_help', { 
                message: `⚠️ Content already typed into notes app! Task is complete.` 
              });
              
              // Task is complete - finish it
              this.sendUpdate('task_completed', { 
                message: `Content already written to notes app` 
              });
              this.status = 'completed';
              return `Task completed: Content written to notes app`;
            }
          }
          
          // If in vision mode and stuck typing, suggest clicking first
          if (this.visionMode && decision.action.type === 'type') {
            this.sendUpdate('loop_help', { 
              message: '⚠️ Stuck in loop - remember to CLICK the input field FIRST before typing!' 
            });
          }
          
          if (this.consecutiveErrors >= 3) {
            this.status = 'stopped';
            return 'Stopped due to repeated errors';
          }
        }

        // Check for stopping conditions
        if (this.shouldStop(decision, observation)) {
          this.sendUpdate('payment_detected', {});
          this.status = 'stopped';
          return 'Stopped before payment/sensitive action';
        }

        // Small delay between iterations
        await new Promise(resolve => setTimeout(resolve, 500));
      }

      if (this.isStopped) {
        this.status = 'stopped';
        return 'Stopped by user';
      }

      this.status = 'max_iterations';
      this.sendUpdate('max_iterations_reached', {});
      return 'Maximum iterations reached';

    } catch (error) {
      this.status = 'error';
      this.sendUpdate('error', {
        error: error.message,
      });
      throw error;
    } finally {
      // For persistent contexts, keep browser open for reuse
      // Only close if explicitly requested
      const isPersistentContext = this.browser && this.browser.context && 
                                   this.browser.context.browser && 
                                   this.browser.context.browser().isConnected();
      
      if (isPersistentContext) {
        // Keep browser open for reuse - don't close it
        console.log('✓ Keeping browser open for reuse (persistent context)');
        this.sendUpdate('browser_kept_open', {
          message: 'Browser kept open for reuse - your sessions are maintained',
        });
      } else {
        // Non-persistent context - close normally
        // Keep browser open longer so you can inspect the final state
        if (!this.isStopped) {
          this.sendUpdate('browser_keeping_open', {
            message: 'Browser will stay open for 10 seconds for inspection...',
          });
          // Keep browser open for 10 seconds so you can see the final result
          await new Promise(resolve => setTimeout(resolve, 10000));
        }
        this.sendUpdate('browser_closing', {});
        await this.browser.close();
        this.sendUpdate('browser_closed', {});
      }
      
      // Cleanup desktop controller
      if (this.desktop) {
        await this.desktop.close();
      }
      if (this.screenshotInterval) {
        clearInterval(this.screenshotInterval);
      }
    }
  }

  /**
   * Perform research and synthesize information from multiple sources
   * @param {string} query - Research query
   * @param {Object} data - Action data (may contain searchQuery, maxSources, etc.)
   * @returns {Promise<string>} Synthesized response
   */
  async performResearchAndSynthesize(query, data = {}) {
    const searchQuery = data.searchQuery || query;
    const maxSources = data.maxSources || 5;
    
    this.sendUpdate('research_started', { 
      query: searchQuery,
      message: `🔍 Starting research: "${searchQuery}"`
    });

    try {
      // Step 1: Search on Google
      this.sendUpdate('research_searching', { 
        message: `🔎 Searching Google for: "${searchQuery}"`
      });
      
      await this.browser.executeAction({
        type: 'goto',
        data: { url: `https://www.google.com/search?q=${encodeURIComponent(searchQuery)}` }
      });
      
      await this.browser.waitForPageReady();
      await new Promise(resolve => setTimeout(resolve, 2000));

      // Step 2: Extract search results
      this.sendUpdate('research_extracting', { 
        message: '📄 Extracting search results...'
      });

      const searchResults = await this.browser.page.evaluate(() => {
        const results = [];
        // Try to find Google search result links
        const links = document.querySelectorAll('a[href*="/url?q="], a[href^="http"]');
        
        links.forEach(link => {
          const href = link.getAttribute('href');
          if (href && href.startsWith('http') && !href.includes('google.com') && !href.includes('youtube.com/watch')) {
            const title = link.textContent?.trim() || link.querySelector('h3')?.textContent?.trim() || '';
            if (title && title.length > 10 && !results.find(r => r.url === href)) {
              // Extract actual URL from Google redirect
              let actualUrl = href;
              if (href.includes('/url?q=')) {
                const match = href.match(/\/url\?q=([^&]+)/);
                if (match) actualUrl = decodeURIComponent(match[1]);
              }
              
              results.push({
                title: title.substring(0, 200),
                url: actualUrl
              });
            }
          }
        });
        
        return results.slice(0, 10); // Get top 10 results
      });

      if (searchResults.length === 0) {
        // Fallback: try to find any links on the page
        const pageText = await this.browser.getPageText();
        return `I found search results but couldn't extract specific links. Here's what I found:\n\n${pageText.substring(0, 2000)}`;
      }

      this.sendUpdate('research_sources_found', { 
        count: searchResults.length,
        sources: searchResults.slice(0, maxSources).map(s => s.title)
      });

      // Step 3: Visit each source and extract content
      const sources = [];
      for (let i = 0; i < Math.min(searchResults.length, maxSources); i++) {
        const result = searchResults[i];
        
        try {
          this.sendUpdate('research_visiting', { 
            source: i + 1,
            total: Math.min(searchResults.length, maxSources),
            url: result.url,
            title: result.title
          });

          // Open in new tab to preserve search results
          const page = await this.browser.context.newPage();
          await page.goto(result.url, { waitUntil: 'domcontentloaded', timeout: 10000 });
          await new Promise(resolve => setTimeout(resolve, 2000));

          // Extract content
          const pageText = await page.evaluate(() => {
            // Remove scripts, styles, nav, footer
            const scripts = document.querySelectorAll('script, style, nav, footer, header, aside');
            scripts.forEach(el => el.remove());
            
            return document.body?.innerText || document.body?.textContent || '';
          });

          const extracted = this.researchSynthesizer.extractMainContent(pageText, result.url);
          sources.push({
            ...extracted,
            title: result.title || extracted.title
          });

          await page.close();
          await new Promise(resolve => setTimeout(resolve, 1000)); // Rate limiting
        } catch (error) {
          console.warn(`Failed to extract from ${result.url}:`, error.message);
          // Continue with other sources
        }
      }

      if (sources.length === 0) {
        return `I couldn't extract content from the search results. Please try a different query or check your internet connection.`;
      }

      // Step 4: Synthesize the information
      this.sendUpdate('research_synthesizing', { 
        message: `🧠 Synthesizing information from ${sources.length} sources...`
      });

      const synthesizedResponse = await this.researchSynthesizer.synthesize(query, sources);

      return synthesizedResponse;
    } catch (error) {
      throw new Error(`Research failed: ${error.message}`);
    }
  }

  /**
   * Start streaming screenshots for live browser preview
   */
  startScreenshotStreaming() {
    // Send screenshot updates every 2 seconds
    this.screenshotInterval = setInterval(async () => {
      try {
        if (this.browser && this.browser.page) {
          const screenshot = await this.browser.captureScreenshot();
          const base64 = screenshot.toString('base64');
          this.sendUpdate('browser_screenshot', {
            image: `data:image/png;base64,${base64}`,
            timestamp: Date.now()
          });
        }
      } catch (error) {
        // Silently fail - browser might be closing
        if (this.screenshotInterval) {
          clearInterval(this.screenshotInterval);
        }
      }
    }, 2000); // Update every 2 seconds
  }

  /**
   * Checks if agent is stuck in a loop
   * @returns {boolean} True if in a loop
   */
  isInLoop() {
    if (this.lastActions.length < 3) return false;
    
    // Check if last 3 actions are identical
    const last3 = this.lastActions.slice(-3);
    const allSame = last3.every(action => 
      action.type === last3[0].type &&
      action.selector === last3[0].selector &&
      action.value === last3[0].value &&
      action.appName === last3[0].appName // Also check appName for desktop actions
    );
    
    return allSame;
  }

  /**
   * Analyzes goal complexity to provide better context
   * @param {string} goal - User's goal
   * @returns {Object} Complexity analysis
   */
  analyzeGoalComplexity(goal) {
    const goalLower = goal.toLowerCase();
    const complexity = {
      level: 'simple',
      steps: 1,
      requiresDataExtraction: false,
      requiresMultipleSites: false,
      requiresDesktopApp: false,
    };
    
    // Check for data extraction keywords
    if (goalLower.includes('extract') || goalLower.includes('scrape') || 
        goalLower.includes('list') || goalLower.includes('find all')) {
      complexity.requiresDataExtraction = true;
      complexity.level = 'medium';
      complexity.steps = 3;
    }
    
    // Check for multiple sites
    if (goalLower.includes('and') && (goalLower.includes('then') || goalLower.includes('also'))) {
      complexity.requiresMultipleSites = true;
      complexity.level = 'complex';
      complexity.steps = 5;
    }
    
    // Check for desktop app usage
    if (goalLower.includes('notes') || goalLower.includes('desktop app') || 
        goalLower.includes('write to') || goalLower.includes('save to')) {
      complexity.requiresDesktopApp = true;
      if (complexity.level === 'simple') complexity.level = 'medium';
      complexity.steps += 2;
    }
    
    // Complex multi-step tasks
    if (complexity.steps > 3 || goalLower.split(' ').length > 15) {
      complexity.level = 'complex';
    }
    
    return complexity;
  }

  /**
   * Analyzes task progress to provide better context
   * @param {string} goal - User's goal
   * @param {Array} actionHistory - History of actions
   * @returns {Object} Progress analysis
   */
  analyzeTaskProgress(goal, actionHistory) {
    const goalLower = goal.toLowerCase();
    const progress = {
      percentage: 0,
      currentStep: 'starting',
      completedSteps: [],
      remainingSteps: [],
    };
    
    // Analyze based on goal keywords and actions taken
    if (goalLower.includes('youtube') && goalLower.includes('channel')) {
      const hasNavigated = actionHistory.some(a => a.type === 'goto' && a.url?.includes('youtube'));
      const hasSearched = actionHistory.some(a => a.type === 'fill' || a.type === 'click');
      const hasScraped = actionHistory.some(a => a.type === 'scrape');
      const hasWritten = actionHistory.some(a => a.type === 'type_text');
      
      if (hasNavigated) progress.completedSteps.push('navigate');
      if (hasSearched) progress.completedSteps.push('search');
      if (hasScraped) progress.completedSteps.push('extract');
      if (hasWritten) progress.completedSteps.push('write');
      
      if (!hasNavigated) progress.remainingSteps.push('navigate to YouTube');
      if (!hasSearched) progress.remainingSteps.push('search for channels');
      if (!hasScraped) progress.remainingSteps.push('extract channel data');
      if (!hasWritten) progress.remainingSteps.push('write to notes');
      
      progress.percentage = (progress.completedSteps.length / 4) * 100;
      progress.currentStep = progress.remainingSteps[0] || 'completed';
    }
    
    return progress;
  }

  /**
   * Checks if agent should stop (e.g., before payment)
   * @param {Object} decision - Agent's decision
   * @param {string} observation - Action observation
   * @returns {boolean} True if should stop
   */
  shouldStop(decision, observation) {
    const stopKeywords = [
      'payment',
      'pay now',
      'checkout',
      'credit card',
      'billing',
      'confirm purchase',
      'enter payment',
      'payment method',
      'billing address',
    ];

    // Don't stop on navigation/login buttons - only stop on actual payment forms
    const context = `${decision.thought} ${observation}`.toLowerCase();
    
    // Check if it's a payment-related action (not just a button in navigation)
    const isPaymentContext = stopKeywords.some(keyword => context.includes(keyword));
    
    // Also check if we're about to fill payment fields
    if (decision.action?.type === 'fill') {
      const selector = decision.action.data?.selector || '';
      const paymentFields = ['card', 'cvv', 'expiry', 'billing', 'payment'];
      if (paymentFields.some(field => selector.toLowerCase().includes(field))) {
        return true;
      }
    }
    
    return isPaymentContext;
  }
}

export default BrowserAgent;
