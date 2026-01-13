import express from 'express';
import cors from 'cors';
import { WebSocketServer } from 'ws';
import { createServer } from 'http';
import dotenv from 'dotenv';
import PythonAgentOrchestrator from './services/python-agent-orchestrator.js';
import RecorderService from './services/recorder-service.js';

dotenv.config();

const app = express();
const server = createServer(app);
const wss = new WebSocketServer({ server });

// CORS configuration
app.use(cors({
  origin: '*',
  methods: ['GET', 'POST', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type'],
  credentials: false
}));
app.use(express.json());
app.use(express.static('public')); // Serve static files for screenshots

// Store active agents
const activeAgents = new Map();

// Initialize recorder service (shared instance)
const recorderService = new RecorderService({
  debug: true
});

/**
 * WebSocket connection handler
 */
wss.on('connection', (ws) => {
  console.log('🔌 Client connected');
  
  ws.on('message', async (message) => {
    try {
      const data = JSON.parse(message.toString());
      
      // Handle agent task start request
      if (data.type === 'start_agent_task' || data.type === 'start_python_agent_task') {
        const { goal, options = {} } = data;
        const sessionId = `session-${Date.now()}`;
        console.log(`🎯 Goal [${sessionId}]:`, goal);
    
        // Send initial started event
        ws.send(JSON.stringify({
          type: 'agent_started',
          sessionId,
          goal
        }));

        // Create agent orchestrator
        const orchestrator = new PythonAgentOrchestrator({ debug: true });
        activeAgents.set(sessionId, orchestrator);
        
        // Forward agent updates to WebSocket
        orchestrator.on('agent_update', (update) => {
          ws.send(JSON.stringify({
            ...update,
            sessionId
          }));
        });
        
        orchestrator.on('task_started', (data) => {
          ws.send(JSON.stringify({
            type: 'task_started',
            sessionId,
            data
          }));
        });
        
        orchestrator.on('task_completed', (data) => {
          ws.send(JSON.stringify({
            type: 'task_completed',
            sessionId,
            data
          }));
          activeAgents.delete(sessionId);
        });
        
        orchestrator.on('task_error', (data) => {
          ws.send(JSON.stringify({
            type: 'error',
            sessionId,
            data
          }));
          activeAgents.delete(sessionId);
        });

        orchestrator.on('task_stopped', () => {
          ws.send(JSON.stringify({
            type: 'agent_stopped',
            sessionId
          }));
          activeAgents.delete(sessionId);
        });
        
        try {
          // Start agent task
          const result = await orchestrator.startTask({
            userId: null, // No user authentication
            goal,
            sessionId,
            options: {
              headless: options.headless !== undefined ? options.headless : false,
              ...options
            }
          });
          
          const resultData = result.result || result;
          const formattedResult = typeof resultData === 'string' 
            ? resultData 
            : JSON.stringify(resultData);
          
          ws.send(JSON.stringify({
            type: 'agent_completed',
            sessionId,
            result: formattedResult
          }));
        } catch (error) {
          console.error('❌ Agent error:', error);
          ws.send(JSON.stringify({
            type: 'agent_error',
            sessionId,
            error: error.message
          }));
        }
      }

      // Handle stop request
      if (data.type === 'stop_agent') {
        const { sessionId } = data;
        const agent = activeAgents.get(sessionId);
        
        if (agent) {
          await agent.stop();
          activeAgents.delete(sessionId);
          ws.send(JSON.stringify({
            type: 'agent_stopped',
            sessionId
          }));
        }
      }
    } catch (error) {
      console.error('❌ WebSocket message error:', error);
      ws.send(JSON.stringify({
        type: 'error',
        error: error.message
      }));
    }
  });
  
  ws.on('close', () => {
    console.log('🔌 Client disconnected');
  });
  
  ws.on('error', (error) => {
    console.error('❌ WebSocket error:', error);
  });
});

/**
 * Root endpoint
 */
app.get('/', (req, res) => {
  res.json({
    status: 'ok',
    message: 'HumanaAura Backend is running',
    timestamp: new Date().toISOString(),
    version: '2.0.0',
    features: ['Playwright Browser Automation', 'Gemini AI Integration']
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
 * Recorder API endpoints
 */

// Start recording
app.post('/api/recorder/start', async (req, res) => {
  try {
    const { name, startUrl } = req.body;
    
    if (!name) {
      return res.status(400).json({ error: 'Recording name is required' });
    }
    
    if (recorderService.isRecording()) {
      return res.status(400).json({ error: 'A recording is already in progress' });
    }
    
    const result = await recorderService.startRecording(name, startUrl);
    res.json(result);
  } catch (error) {
    console.error('Failed to start recording:', error);
    res.status(500).json({ error: error.message });
  }
});

// Stop recording
app.post('/api/recorder/stop', async (req, res) => {
  try {
    if (!recorderService.isRecording()) {
      return res.status(400).json({ error: 'No active recording to stop' });
    }
    
    const result = await recorderService.stopRecording();
    res.json(result);
  } catch (error) {
    console.error('Failed to stop recording:', error);
    res.status(500).json({ error: error.message });
  }
});

// Get recording status
app.get('/api/recorder/status', (req, res) => {
  try {
    const status = recorderService.getRecordingStatus();
    res.json(status);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// List all recordings
app.get('/api/recorder/list', (req, res) => {
  try {
    const recordings = recorderService.listRecordings();
    res.json({ recordings });
  } catch (error) {
    console.error('Failed to list recordings:', error);
    res.status(500).json({ error: error.message });
  }
});

// Replay a recording
app.post('/api/recorder/replay', async (req, res) => {
  try {
    const { fileName, params } = req.body;
    
    console.log('🎯 Replay endpoint hit:', { fileName, params });
    
    if (!fileName) {
      return res.status(400).json({ error: 'fileName is required' });
    }
    
    // Start replay in background (don't wait for completion)
    recorderService.replayRecording(fileName, params || {})
      .catch(error => console.error('Replay error:', error));
    
    res.json({ 
      success: true, 
      message: 'Replay started',
      fileName,
      params: params || {}
    });
  } catch (error) {
    console.error('Failed to start replay:', error);
    res.status(500).json({ error: error.message });
  }
});

// Delete a recording
app.delete('/api/recorder/:fileName', (req, res) => {
  try {
    const { fileName } = req.params;
    const result = recorderService.deleteRecording(fileName);
    res.json(result);
  } catch (error) {
    console.error('Failed to delete recording:', error);
    res.status(500).json({ error: error.message });
  }
});

/**
 * Stop agent execution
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
 * Tasks API endpoints
 */

// List all tasks (for now, return empty array or recordings as tasks)
app.get('/api/tasks', (req, res) => {
  try {
    // For now, return empty array since task system is not fully implemented
    // In the future, this could return saved tasks from a database
    res.json({ tasks: [] });
  } catch (error) {
    console.error('Failed to list tasks:', error);
    res.status(500).json({ error: error.message });
  }
});

// Get specific task
app.get('/api/tasks/:taskId', (req, res) => {
  try {
    const { taskId } = req.params;
    res.status(404).json({ error: 'Task not found' });
  } catch (error) {
    console.error('Failed to get task:', error);
    res.status(500).json({ error: error.message });
  }
});

// Execute a task
app.post('/api/tasks/:taskId/execute', async (req, res) => {
  try {
    const { taskId } = req.params;
    const { sessionId } = req.body;
    
    // For now, return error since task execution is not fully implemented
    res.status(501).json({ error: 'Task execution not yet implemented' });
  } catch (error) {
    console.error('Failed to execute task:', error);
    res.status(500).json({ error: error.message });
  }
});

// Delete a task
app.delete('/api/tasks/:taskId', (req, res) => {
  try {
    const { taskId } = req.params;
    res.status(404).json({ error: 'Task not found' });
  } catch (error) {
    console.error('Failed to delete task:', error);
    res.status(500).json({ error: error.message });
  }
});

const PORT = process.env.PORT || 3001;

server.listen(PORT, () => {
  console.log(`🚀 Backend server running on http://localhost:${PORT}`);
  console.log(`📡 WebSocket server ready for connections`);
  console.log(`✨ Features: Playwright + Gemini AI`);
});

