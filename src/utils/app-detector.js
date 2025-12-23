/**
 * Application Detector
 * Detects running applications on the system
 */

import { exec } from 'child_process';
import { promisify } from 'util';

const execAsync = promisify(exec);

class AppDetector {
  constructor() {
    this.platform = process.platform;
    this.runningApps = new Map();
    this.lastCheck = null;
    this.cacheTimeout = 5000; // Cache for 5 seconds
  }

  /**
   * Get list of running applications
   * @param {boolean} forceRefresh - Force refresh cache
   * @returns {Promise<Array<{name: string, pid: number, path: string}>>}
   */
  async getRunningApps(forceRefresh = false) {
    // Return cached result if recent
    if (!forceRefresh && this.lastCheck && (Date.now() - this.lastCheck < this.cacheTimeout)) {
      return Array.from(this.runningApps.values());
    }

    const apps = [];

    try {
      if (this.platform === 'linux') {
        // Linux: Use ps command
        const { stdout } = await execAsync('ps aux | grep -v grep');
        const lines = stdout.split('\n').filter(line => line.trim());
        
        for (const line of lines) {
          const parts = line.trim().split(/\s+/);
          if (parts.length >= 11) {
            const pid = parseInt(parts[1]);
            const command = parts.slice(10).join(' ');
            
            // Extract app name from command
            let appName = command.split('/').pop().split(' ')[0];
            
            // Check for common applications
            if (command.includes('/code') || command.includes('vscode')) {
              apps.push({
                name: 'code',
                displayName: 'Visual Studio Code',
                pid,
                path: command.split(' ')[0],
                isRunning: true
              });
            } else if (command.includes('chrome') || command.includes('google-chrome')) {
              apps.push({
                name: 'chrome',
                displayName: 'Google Chrome',
                pid,
                path: command.split(' ')[0],
                isRunning: true
              });
            } else if (command.includes('firefox')) {
              apps.push({
                name: 'firefox',
                displayName: 'Firefox',
                pid,
                path: command.split(' ')[0],
                isRunning: true
              });
            }
          }
        }
      } else if (this.platform === 'darwin') {
        // macOS: Use osascript
        const { stdout } = await execAsync('osascript -e \'tell application "System Events" to get name of (processes where background only is false)\'');
        const appNames = stdout.split(', ').map(name => name.trim());
        
        for (const appName of appNames) {
          apps.push({
            name: appName.toLowerCase().replace(/\s+/g, '-'),
            displayName: appName,
            pid: null,
            path: null,
            isRunning: true
          });
        }
      } else if (this.platform === 'win32') {
        // Windows: Use tasklist
        const { stdout } = await execAsync('tasklist');
        const lines = stdout.split('\n').filter(line => line.trim());
        
        for (const line of lines) {
          const parts = line.trim().split(/\s+/);
          if (parts.length >= 2) {
            const appName = parts[0].replace('.exe', '').toLowerCase();
            const pid = parseInt(parts[1]);
            
            apps.push({
              name: appName,
              displayName: parts[0],
              pid,
              path: null,
              isRunning: true
            });
          }
        }
      }
    } catch (error) {
      console.error('Error detecting running apps:', error.message);
    }

    // Update cache
    this.runningApps.clear();
    apps.forEach(app => {
      this.runningApps.set(app.name, app);
    });
    this.lastCheck = Date.now();

    return apps;
  }

  /**
   * Check if a specific application is running
   * @param {string} appName - Application name (e.g., 'code', 'chrome', 'firefox')
   * @returns {Promise<boolean>}
   */
  async isAppRunning(appName) {
    const apps = await this.getRunningApps();
    const normalizedName = appName.toLowerCase();
    
    // Check exact match
    if (apps.some(app => app.name === normalizedName)) {
      return true;
    }
    
    // Check partial match
    if (apps.some(app => app.name.includes(normalizedName) || app.displayName.toLowerCase().includes(normalizedName))) {
      return true;
    }
    
    return false;
  }

  /**
   * Get application info if running
   * @param {string} appName - Application name
   * @returns {Promise<Object|null>}
   */
  async getAppInfo(appName) {
    const apps = await this.getRunningApps();
    const normalizedName = appName.toLowerCase();
    
    // Check exact match
    let app = apps.find(a => a.name === normalizedName);
    if (app) return app;
    
    // Check partial match
    app = apps.find(a => a.name.includes(normalizedName) || a.displayName.toLowerCase().includes(normalizedName));
    return app || null;
  }

  /**
   * Get all code editors running
   * @returns {Promise<Array>}
   */
  async getRunningEditors() {
    const apps = await this.getRunningApps();
    const editors = ['code', 'vscode', 'cursor', 'atom', 'sublime', 'vim', 'emacs', 'nano'];
    
    return apps.filter(app => 
      editors.some(editor => app.name.includes(editor) || app.displayName.toLowerCase().includes(editor))
    );
  }

  /**
   * Get all browsers running
   * @returns {Promise<Array>}
   */
  async getRunningBrowsers() {
    const apps = await this.getRunningApps();
    const browsers = ['chrome', 'firefox', 'safari', 'edge', 'brave', 'opera'];
    
    return apps.filter(app => 
      browsers.some(browser => app.name.includes(browser) || app.displayName.toLowerCase().includes(browser))
    );
  }

  /**
   * Clear cache
   */
  clearCache() {
    this.runningApps.clear();
    this.lastCheck = null;
  }
}

export default AppDetector;
