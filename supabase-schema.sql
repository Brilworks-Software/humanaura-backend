-- Create users table in Supabase
-- Run this SQL in your Supabase SQL Editor

CREATE TABLE IF NOT EXISTS users (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  email VARCHAR(255) UNIQUE NOT NULL,
  password VARCHAR(255) NOT NULL,
  name VARCHAR(255),
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Create index on email for faster lookups
CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);

-- Create task_videos table for storing video metadata
CREATE TABLE IF NOT EXISTS task_videos (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  filename VARCHAR(255) NOT NULL,
  storage_path VARCHAR(500) NOT NULL,
  url TEXT NOT NULL,
  description TEXT NOT NULL,
  status VARCHAR(50) DEFAULT 'processing',
  task_id VARCHAR(255),
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Create index for faster lookups
CREATE INDEX IF NOT EXISTS idx_task_videos_status ON task_videos(status);
CREATE INDEX IF NOT EXISTS idx_task_videos_task_id ON task_videos(task_id);

-- Disable RLS for task_videos
ALTER TABLE task_videos DISABLE ROW LEVEL SECURITY;

-- Create learned_tasks table for storing learned tasks
CREATE TABLE IF NOT EXISTS learned_tasks (
  id VARCHAR(255) PRIMARY KEY,
  name VARCHAR(255) NOT NULL,
  description TEXT,
  action_sequence JSONB NOT NULL,
  frame_count INTEGER DEFAULT 0,
  video_path VARCHAR(500),
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Create index for faster lookups
CREATE INDEX IF NOT EXISTS idx_learned_tasks_created_at ON learned_tasks(created_at DESC);

-- Disable RLS for learned_tasks
ALTER TABLE learned_tasks DISABLE ROW LEVEL SECURITY;

-- Disable RLS for users table
ALTER TABLE users DISABLE ROW LEVEL SECURITY;

-- Create search_history table for tracking user searches
CREATE TABLE IF NOT EXISTS search_history (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id UUID REFERENCES users(id) ON DELETE CASCADE,
  goal TEXT NOT NULL,
  search_mode VARCHAR(50) DEFAULT 'browser',
  status VARCHAR(50) DEFAULT 'started',
  result TEXT,
  session_id VARCHAR(255),
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Create indexes
CREATE INDEX IF NOT EXISTS idx_search_history_user_id ON search_history(user_id);
CREATE INDEX IF NOT EXISTS idx_search_history_created_at ON search_history(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_search_history_session_id ON search_history(session_id);

-- Disable RLS
ALTER TABLE search_history DISABLE ROW LEVEL SECURITY;

-- Create ai_experiences table for reinforcement learning
CREATE TABLE IF NOT EXISTS ai_experiences (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  state JSONB NOT NULL,
  action JSONB NOT NULL,
  reward FLOAT DEFAULT 0,
  next_state JSONB,
  success BOOLEAN DEFAULT false,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ai_experiences_success ON ai_experiences(success);
CREATE INDEX IF NOT EXISTS idx_ai_experiences_created_at ON ai_experiences(created_at DESC);

ALTER TABLE ai_experiences DISABLE ROW LEVEL SECURITY;

-- Create saved_sessions table for auto-login
CREATE TABLE IF NOT EXISTS saved_sessions (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id UUID REFERENCES users(id) ON DELETE CASCADE,
  domain VARCHAR(255) NOT NULL,
  email VARCHAR(255) NOT NULL,
  password VARCHAR(255) NOT NULL,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  UNIQUE(user_id, domain)
);

CREATE INDEX IF NOT EXISTS idx_saved_sessions_user_id ON saved_sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_saved_sessions_domain ON saved_sessions(domain);

ALTER TABLE saved_sessions DISABLE ROW LEVEL SECURITY;

