import express from 'express';
import cors from 'cors';
import { WebSocketServer } from 'ws';
import { createServer } from 'http';
import dotenv from 'dotenv';
import multer from 'multer';
import { join } from 'path';
import { mkdir } from 'fs/promises';
import { existsSync } from 'fs';
import PythonAgentOrchestrator from './services/python-agent-orchestrator.js';
import VideoAnalyzer from './utils/video-analyzer.js';
import TaskRecorder from './utils/task-recorder.js';
import SessionManager from './services/session-manager.js';
import authRoutes from './routes/auth-routes.js';
import { supabase } from './config/supabase.js';
import { readFile, unlink } from 'fs/promises';

dotenv.config();

const app = express();
const server = createServer(app);
const wss = new WebSocketServer({ server });

// Configure multer for file uploads - define uploadsDir first
const uploadsDir = join(process.cwd(), 'uploads');
if (!existsSync(uploadsDir)) {
  mkdir(uploadsDir, { recursive: true }).catch(() => {});
}

// CORS configuration - allow all origins for development and production
app.use(cors({
  origin: '*', // Allow all origins (you can restrict this in production if needed)
  methods: ['GET', 'POST', 'DELETE', 'PUT', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization'],
  credentials: false
}));
app.use(express.json());
app.use(express.static('public')); // Serve static files for screenshots
app.use('/uploads', express.static(uploadsDir)); // Serve uploaded videos from uploads directory

// Auth routes
app.use('/api/auth', authRoutes);

// Initialize video analyzer and task recorder
const videoAnalyzer = new VideoAnalyzer();
const taskRecorder = new TaskRecorder();
const sessionManager = new SessionManager();

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, uploadsDir);
  },
  filename: (req, file, cb) => {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
    cb(null, `video-${uniqueSuffix}-${file.originalname}`);
  }
});

const upload = multer({
  storage: storage,
  limits: {
    fileSize: 500 * 1024 * 1024, // 500MB limit
  },
  fileFilter: (req, file, cb) => {
    // Accept video files
    const videoMimeTypes = ['video/mp4', 'video/webm', 'video/quicktime', 'video/x-msvideo'];
    if (videoMimeTypes.includes(file.mimetype) || file.originalname.match(/\.(mp4|webm|mov|avi)$/i)) {
      cb(null, true);
    } else {
      cb(new Error('Only video files are allowed (mp4, webm, mov, avi)'));
    }
  }
});

// Store active agents
const activeAgents = new Map();

/**
 * Broadcast message to all connected clients
 */
function broadcast(message) {
  wss.clients.forEach((client) => {
    if (client.readyState === 1) { // WebSocket.OPEN
      client.send(JSON.stringify(message));
    }
  });
}

/**
 * WebSocket connection handler
 */
wss.on('connection', (ws) => {
  console.log('Client connected');
  
  ws.on('message', async (message) => {
    try {
      const data = JSON.parse(message.toString());
      
      // Handle screenshot request
      if (data.type === 'request_screenshot' && data.sessionId) {
        const agent = activeAgents.get(data.sessionId);
        if (agent && agent.browser && agent.browser.page) {
          try {
            const screenshot = await agent.browser.captureScreenshot();
            const base64 = screenshot.toString('base64');
            
            ws.send(JSON.stringify({
              type: 'browser_screenshot',
              sessionId: data.sessionId,
              image: `data:image/png;base64,${base64}`,
              timestamp: Date.now(),
            }));
          } catch (error) {
            ws.send(JSON.stringify({
              type: 'error',
              message: `Failed to capture screenshot: ${error.message}`,
            }));
          }
        } else {
          ws.send(JSON.stringify({
            type: 'error',
            message: 'Browser not available for this session',
          }));
        }
      }
      
      // Handle browser view info request
      if (data.type === 'request_browser_view' && data.sessionId) {
        const agent = activeAgents.get(data.sessionId);
        if (agent && agent.browser && agent.browser.page) {
          try {
            const url = await agent.browser.getCurrentUrl();
            const title = await agent.browser.page.title().catch(() => 'Unknown');
            
            ws.send(JSON.stringify({
              type: 'browser_view',
              sessionId: data.sessionId,
              url,
              title,
              timestamp: Date.now(),
            }));
          } catch (error) {
            ws.send(JSON.stringify({
              type: 'error',
              message: `Failed to get browser view: ${error.message}`,
            }));
          }
        } else {
          ws.send(JSON.stringify({
            type: 'error',
            message: 'Browser not available for this session',
          }));
        }
      }

      // Handle Python agent task start request
      if (data.type === 'start_python_agent_task') {
        const { goal, userId, options } = data;
        const sessionId = `session-${Date.now()}`;
        console.log(`🎯 Goal [${sessionId}]:`, goal);
    
        // Send initial started event with sessionId so frontend can track it
        ws.send(JSON.stringify({
          type: 'agent_started',
          sessionId: sessionId,
          goal: goal
        }));

        // Use Python agent orchestrator
        const orchestrator = new PythonAgentOrchestrator({ debug: true });
        
        // Store in active agents so it can be stopped
        activeAgents.set(sessionId, orchestrator);
        
        // Forward agent updates to WebSocket
        orchestrator.on('agent_update', (update) => {
          ws.send(JSON.stringify({
            ...update,
            sessionId: sessionId // Ensure sessionId is attached
          }));
        });
        
        orchestrator.on('task_started', (data) => {
          ws.send(JSON.stringify({
            type: 'task_started',
            sessionId: sessionId,
            data: data
          }));
        });
        
        orchestrator.on('task_completed', (data) => {
          ws.send(JSON.stringify({
            type: 'task_completed', // This is redundant with agent_completed but useful for debug
            sessionId: sessionId,
            data: data
          }));
          // Clean up
          activeAgents.delete(sessionId);
        });
        
        orchestrator.on('task_error', (data) => {
          ws.send(JSON.stringify({
            type: 'error',
            sessionId: sessionId,
            data: data
          }));
          // Clean up
          activeAgents.delete(sessionId);
        });

        orchestrator.on('task_stopped', () => {
             ws.send(JSON.stringify({
                type: 'agent_stopped',
                sessionId: sessionId
             }));
             activeAgents.delete(sessionId);
        });
        
        try {
          // Start Python agent task
          const result = await orchestrator.startTask({
            userId,
            goal,
            sessionId,  // Pass sessionId to orchestrator
            options: {
              headless: false,
              ...options
            }
          });
          
          // Ensure result is properly formatted as a string
          const resultData = result.result || result;
          const formattedResult = typeof resultData === 'string' 
            ? resultData 
            : JSON.stringify(resultData);
          
          ws.send(JSON.stringify({
            type: 'agent_completed', // Frontend expects this for final status
            sessionId: sessionId,
            result: formattedResult
          }));
        } catch (error) {
          console.error('Agent error:', error);
          ws.send(JSON.stringify({
            type: 'agent_error',
            sessionId: sessionId,
            error: error.message
          }));
        }
      }
    } catch (error) {
      console.error('WebSocket message error:', error);
    }
  });
  
  ws.on('close', () => {
    console.log('Client disconnected');
  });
  
  ws.on('error', (error) => {
    console.error('WebSocket error:', error);
  });
});

/**
 * API: Start agent execution
 */
app.post('/api/agent/start', async (req, res) => {
  const { goal, sessionId, useVision = false, searchMode = 'browser', userId } = req.body;
  
  if (!goal) {
    return res.status(400).json({ error: 'Goal is required' });
  }
  
  const id = sessionId || `session-${Date.now()}`;
  
  // Save search to history
  let searchHistoryId = null;
  if (userId) {
    try {
      const { data, error } = await supabase
        .from('search_history')
        .insert([{
          user_id: userId,
          goal,
          search_mode: searchMode,
          status: 'started',
          session_id: id
        }])
        .select()
        .single();
      
      if (!error) searchHistoryId = data.id;
    } catch (e) {
      console.warn('Failed to save search history:', e.message);
    }
  }
  
  // Modify goal based on search mode
  let processedGoal = goal;
  if (searchMode === 'research') {
    processedGoal = `Research and provide a comprehensive answer: ${goal}. Search multiple sources, synthesize information, and provide detailed insights with sources.`;
  }
  
  // Send initial message
  broadcast({
    type: 'agent_started',
    sessionId: id,
    goal: processedGoal,
    searchMode,
    timestamp: new Date().toISOString(),
  });
  
  try {
    // DEPRECATED: Old JavaScript agent - use Python agent instead via WebSocket
    // Send error message directing to use Python agent
    res.status(400).json({
      error: 'This endpoint is deprecated. Please use the Python agent via WebSocket.',
      message: 'Send a WebSocket message with type: "start_python_agent_task"'
    });
    
    /* OLD CODE - COMMENTED OUT
    // Create agent instance with userId for credential lookup
    const agent = new BrowserAgent((message) => {
      // Callback for real-time updates
      broadcast({
        type: 'agent_update',
        sessionId: id,
        ...message,
        timestamp: new Date().toISOString(),
      });
    }, useVision, userId);
    
    // Store agent
    activeAgents.set(id, agent);
    
    // Start agent execution (non-blocking)
    agent.execute(processedGoal)
      .then(async (result) => {
        // Update search history
        if (searchHistoryId) {
          await supabase
            .from('search_history')
            .update({ status: 'completed', result: JSON.stringify(result) })
            .eq('id', searchHistoryId);
        }
        
        broadcast({
          type: 'agent_completed',
          sessionId: id,
          result,
          timestamp: new Date().toISOString(),
        });
        activeAgents.delete(id);
      })
      .catch(async (error) => {
        console.error('Agent execution error:', error);
        
        // Update search history
        if (searchHistoryId) {
          await supabase
            .from('search_history')
            .update({ status: 'failed', result: JSON.stringify({ error: error.message }) })
            .eq('id', searchHistoryId);
        }
        
        broadcast({
          type: 'agent_error',
          sessionId: id,
          error: error.message,
          timestamp: new Date().toISOString(),
        });
        activeAgents.delete(id);
      });
    */
    
    // Don't send another response - already sent deprecation error above
    return;
  } catch (error) {
    res.status(500).json({
      error: error.message,
    });
  }
});

/**
 * API: Stop agent execution
 */
app.post('/api/agent/stop', async (req, res) => {
  const { sessionId } = req.body;
  
  if (!sessionId) {
    return res.status(400).json({ error: 'Session ID is required' });
  }
  
  const agent = activeAgents.get(sessionId);
  
  if (!agent) {
    return res.status(404).json({ error: 'Agent session not found' });
  }
  
  try {
    await agent.stop();
    activeAgents.delete(sessionId);
    
    broadcast({
      type: 'agent_stopped',
      sessionId,
      timestamp: new Date().toISOString(),
    });
    
    res.json({
      success: true,
      message: 'Agent stopped',
    });
  } catch (error) {
    res.status(500).json({
      error: error.message,
    });
  }
});

/**
 * API: Get agent status
 */
app.get('/api/agent/status/:sessionId', (req, res) => {
  const { sessionId } = req.params;
  const agent = activeAgents.get(sessionId);
  
  if (!agent) {
    return res.status(404).json({ error: 'Agent session not found' });
  }
  
  res.json({
    success: true,
    status: agent.getStatus(),
  });
});

/**
 * API: Get browser screenshot for a session (returns image directly)
 */
app.get('/api/browser/screenshot/:sessionId', async (req, res) => {
  const { sessionId } = req.params;
  const agent = activeAgents.get(sessionId);
  
  if (!agent) {
    return res.status(404).set('Content-Type', 'application/json').send(JSON.stringify({ error: 'Agent session not found' }));
  }
  
  try {
    if (!agent.browser) {
      return res.status(404).set('Content-Type', 'application/json').send(JSON.stringify({ error: 'Browser controller not initialized' }));
    }
    
    if (!agent.browser.page) {
      return res.status(404).set('Content-Type', 'application/json').send(JSON.stringify({ error: 'Browser page not available. Browser may still be launching...' }));
    }
    
    // Check if page is closed
    if (agent.browser.page.isClosed()) {
      return res.status(404).set('Content-Type', 'application/json').send(JSON.stringify({ error: 'Browser page is closed' }));
    }
    
    const screenshot = await agent.browser.captureScreenshot();
    
    if (!screenshot || screenshot.length === 0) {
      return res.status(500).set('Content-Type', 'application/json').send(JSON.stringify({ error: 'Screenshot is empty' }));
    }
    
    // Return image directly as PNG with CORS headers
    res.set({
      'Content-Type': 'image/png',
      'Cache-Control': 'no-cache, no-store, must-revalidate',
      'Pragma': 'no-cache',
      'Expires': '0',
      'Access-Control-Allow-Origin': '*', // Allow CORS for images
      'Access-Control-Allow-Methods': 'GET',
      'Access-Control-Allow-Headers': 'Content-Type'
    });
    res.send(screenshot);
  } catch (error) {
    console.error('Screenshot endpoint error:', error);
    res.status(500).set('Content-Type', 'application/json').send(JSON.stringify({ 
      error: error.message || 'Failed to capture screenshot',
      details: process.env.NODE_ENV === 'development' ? error.stack : undefined
    }));
  }
});

/**
 * API: Get browser view info (URL, title, etc.)
 */
app.get('/api/browser/view/:sessionId', async (req, res) => {
  const { sessionId } = req.params;
  const agent = activeAgents.get(sessionId);
  
  if (!agent) {
    return res.status(404).json({ error: 'Agent session not found' });
  }
  
  try {
    if (!agent.browser || !agent.browser.page) {
      return res.status(404).json({ error: 'Browser not available for this session' });
    }
    
    const url = await agent.browser.getCurrentUrl();
    const title = await agent.browser.page.title().catch(() => 'Unknown');
    
    res.json({
      success: true,
      url,
      title,
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    res.status(500).json({
      error: error.message,
    });
  }
});

/**
 * API: Upload and analyze video recording
 */
app.post('/api/video/upload', upload.single('video'), async (req, res) => {
  if (!req.file) {
    return res.status(400).json({ error: 'No video file uploaded' });
  }

  const { description } = req.body;
  if (!description) {
    return res.status(400).json({ error: 'Task description is required' });
  }

  const videoPath = req.file.path;
  const sessionId = req.body.sessionId || `video-${Date.now()}`;
  const fileName = `${Date.now()}-${req.file.originalname}`;

  try {
    let storageUrl = null;
    let storagePath = fileName;
    
    // Try to upload to Supabase Storage (optional - will fallback to local if bucket doesn't exist)
    try {
      const fileBuffer = await readFile(videoPath);
      const { data: uploadData, error: uploadError } = await supabase.storage
        .from('videos')
        .upload(fileName, fileBuffer, {
          contentType: req.file.mimetype,
          upsert: false
        });

      if (!uploadError && uploadData) {
        // Get public URL if upload succeeded
        const { data: { publicUrl } } = supabase.storage
          .from('videos')
          .getPublicUrl(fileName);
        storageUrl = publicUrl;
        console.log('✅ Video uploaded to Supabase Storage');
      } else {
        console.warn('⚠️ Supabase Storage upload failed (bucket may not exist), using local storage:', uploadError?.message);
        // Use local file path as fallback - construct URL relative to server
        // req.file.filename is the name multer saved the file as
        const baseUrl = process.env.API_URL || `http://localhost:${process.env.PORT || 3001}`;
        storageUrl = `${baseUrl}/uploads/${req.file.filename}`;
        storagePath = req.file.filename; // Store just the filename for local access
      }
    } catch (storageError) {
      console.warn('⚠️ Supabase Storage not available, using local storage:', storageError.message);
      // Use local file path as fallback - construct URL relative to server
      // req.file.filename is the name multer saved the file as
      const baseUrl = process.env.API_URL || `http://localhost:${process.env.PORT || 3001}`;
      storageUrl = `${baseUrl}/uploads/${req.file.filename}`;
      storagePath = req.file.filename; // Store just the filename for local access
    }

    // Save video metadata to database (always save, even if storage upload failed)
    const { data: videoRecord, error: dbError } = await supabase
      .from('task_videos')
      .insert([{
        filename: req.file.originalname,
        storage_path: storagePath,
        url: storageUrl || videoPath, // Use local path if no storage URL
        description,
        status: 'processing'
      }])
      .select()
      .single();

    if (dbError) throw dbError;

    // Send initial message
    broadcast({
      type: 'video_uploaded',
      sessionId,
      filename: req.file.originalname,
      timestamp: new Date().toISOString(),
    });

    // Analyze video in background
    videoAnalyzer.analyzeVideo(videoPath, {
      fps: 1,
      description, // Pass description to analyzer
      callback: (progress) => {
        broadcast({
          type: 'video_analysis_progress',
          sessionId,
          ...progress,
          timestamp: new Date().toISOString(),
        });
      }
    })
      .then(async (learnedTask) => {
        if (!learnedTask.actionSequence || learnedTask.actionSequence.length === 0) {
          throw new Error('No actions detected in video.');
        }
        
        const taskId = await taskRecorder.saveTask(learnedTask);
        
        // Update video status
        await supabase
          .from('task_videos')
          .update({ status: 'completed', task_id: taskId })
          .eq('id', videoRecord.id);
        
        broadcast({
          type: 'video_analysis_complete',
          sessionId,
          taskId,
          task: {
            id: taskId,
            name: learnedTask.name,
            description: learnedTask.description,
            actionCount: learnedTask.actionSequence.length,
          },
          timestamp: new Date().toISOString(),
        });
        
        // Clean up local file only if it was uploaded to Supabase Storage
        // If using local storage, keep the file
        if (storageUrl && storageUrl.startsWith('http')) {
          await unlink(videoPath).catch(() => {});
        }
      })
      .catch(async (error) => {
        // Update video status to failed
        await supabase
          .from('task_videos')
          .update({ status: 'failed' })
          .eq('id', videoRecord.id);
        
        broadcast({
          type: 'video_analysis_error',
          sessionId,
          error: error.message,
          timestamp: new Date().toISOString(),
        });
        
        // Don't delete local file if we're using local storage
        if (storageUrl && storageUrl.startsWith('http')) {
          await unlink(videoPath).catch(() => {});
        }
      });

    res.json({
      success: true,
      sessionId,
      videoId: videoRecord.id,
      message: 'Video uploaded and analysis started',
      filename: req.file.originalname,
    });
  } catch (error) {
    // Only delete file on error if it's a critical error (not just storage upload failure)
    // The file might be needed for local processing
    console.error('Video upload error:', error);
    res.status(500).json({
      error: error.message || 'Failed to upload video',
      details: process.env.NODE_ENV === 'development' ? error.stack : undefined
    });
  }
});

/**
 * API: List all learned tasks
 */
app.get('/api/tasks', async (req, res) => {
  try {
    const tasks = await taskRecorder.listTasks();
    res.json({
      success: true,
      tasks,
    });
  } catch (error) {
    res.status(500).json({
      error: error.message,
    });
  }
});

/**
 * API: Get a specific learned task
 */
app.get('/api/tasks/:taskId', async (req, res) => {
  const { taskId } = req.params;
  
  try {
    const task = await taskRecorder.loadTask(taskId);
    res.json({
      success: true,
      task,
    });
  } catch (error) {
    res.status(404).json({
      error: error.message,
    });
  }
});

/**
 * API: Execute a learned task
 */
app.post('/api/tasks/:taskId/execute', async (req, res) => {
  const { taskId } = req.params;
  const { sessionId, userId } = req.body;
  
  try {
    const task = await taskRecorder.loadTask(taskId);
    const goal = taskRecorder.taskToGoal(task);
    
    const id = sessionId || `session-${Date.now()}`;
    
    // Send initial message
    broadcast({
      type: 'task_execution_started',
      sessionId: id,
      taskId,
      taskName: task.name,
      timestamp: new Date().toISOString(),
    });
    
    // Create agent instance with userId for credential lookup
    const agent = new BrowserAgent((message) => {
      broadcast({
        type: 'agent_update',
        sessionId: id,
        ...message,
        timestamp: new Date().toISOString(),
      });
    }, false, userId);
    
    // Store agent
    activeAgents.set(id, agent);
    
    // Execute task (non-blocking)
    agent.execute(goal)
      .then((result) => {
        broadcast({
          type: 'task_execution_complete',
          sessionId: id,
          taskId,
          result,
          timestamp: new Date().toISOString(),
        });
        activeAgents.delete(id);
      })
      .catch((error) => {
        broadcast({
          type: 'task_execution_error',
          sessionId: id,
          taskId,
          error: error.message,
          timestamp: new Date().toISOString(),
        });
        activeAgents.delete(id);
      });
    
    res.json({
      success: true,
      sessionId: id,
      taskId,
      message: 'Task execution started',
    });
  } catch (error) {
    res.status(500).json({
      error: error.message,
    });
  }
});

/**
 * API: Delete a learned task
 */
app.delete('/api/tasks/:taskId', async (req, res) => {
  const { taskId } = req.params;
  
  try {
    await taskRecorder.deleteTask(taskId);
    res.json({
      success: true,
      message: 'Task deleted',
    });
  } catch (error) {
    res.status(404).json({
      error: error.message,
    });
  }
});

/**
 * Root endpoint - Simple verification endpoint
 */
app.get('/', (req, res) => {
  res.json({
    status: 'ok',
    message: 'AutoAI Backend is running',
    timestamp: new Date().toISOString(),
    version: '1.0.0'
  });
});

/**
 * Health check
 */
app.get('/api/health', (req, res) => {
  res.json({
    status: 'ok',
    timestamp: new Date().toISOString(),
    activeSessions: activeAgents.size,
  });
});

/**
 * API: Get user search history
 */
app.get('/api/search-history/:userId', async (req, res) => {
  const { userId } = req.params;
  const { limit = 50 } = req.query;
  
  try {
    const { data, error } = await supabase
      .from('search_history')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(parseInt(limit));
    
    if (error) throw error;
    
    res.json({
      success: true,
      history: data,
    });
  } catch (error) {
    res.status(500).json({
      error: error.message,
    });
  }
});

/**
 * API: Save login credentials
 */
app.post('/api/credentials/save', async (req, res) => {
  const { domain, email, password, userId } = req.body;
  
  if (!domain || !email || !password) {
    return res.status(400).json({ error: 'Domain, email, and password are required' });
  }
  
  try {
    await sessionManager.saveCredentials(domain, email, password, userId);
    res.json({
      success: true,
      message: `Credentials saved for ${domain}`,
    });
  } catch (error) {
    res.status(500).json({
      error: error.message,
    });
  }
});

/**
 * API: Get saved credentials for user
 */
app.get('/api/credentials/:userId', async (req, res) => {
  const { userId } = req.params;
  
  if (!userId || userId === 'undefined' || userId === 'null') {
    return res.status(400).json({
      error: 'User ID is required',
    });
  }
  
  try {
    // Check if Supabase is configured
    if (!process.env.SUPABASE_URL || !process.env.SUPABASE_ANON_KEY) {
      console.error('Supabase configuration missing');
      return res.status(500).json({
        error: 'Database configuration error',
      });
    }
    
    const { data, error } = await supabase
      .from('saved_sessions')
      .select('id, domain, email, created_at')
      .eq('user_id', userId);
    
    if (error) {
      console.error('Supabase query error:', error);
      throw error;
    }
    
    res.json({
      success: true,
      credentials: data || [],
    });
  } catch (error) {
    console.error('Error fetching credentials:', error);
    res.status(500).json({
      error: error.message || 'Failed to fetch credentials',
    });
  }
});

/**
 * API: Delete saved credentials
 */
app.delete('/api/credentials/:id', async (req, res) => {
  const { id } = req.params;
  
  try {
    const { error } = await supabase
      .from('saved_sessions')
      .delete()
      .eq('id', id);
    
    if (error) throw error;
    
    res.json({
      success: true,
      message: 'Credentials deleted',
    });
  } catch (error) {
    res.status(500).json({
      error: error.message,
    });
  }
});

const PORT = process.env.PORT || 3001;

server.listen(PORT, () => {
  console.log(`🚀 Backend server running on http://localhost:${PORT}`);
  console.log(`📡 WebSocket server ready for connections`);
});

