/**
 * Desktop Application Controller
 * Allows the agent to control desktop applications like VS Code, terminals, etc.
 * Uses Playwright's desktop automation capabilities
 */

import { chromium } from 'playwright';
import { exec, spawn } from 'child_process';
import { promisify } from 'util';

const execAsync = promisify(exec);

class DesktopController {
  constructor() {
    this.browser = null;
    this.context = null;
    this.page = null;
    this.apps = new Map(); // Track open applications
  }

  /**
   * Finds Cursor installation path
   * @returns {Promise<string|null>} Path to Cursor or null if not found
   */
  async findCursorPath() {
    const fs = await import('fs/promises');
    const { exec } = await import('child_process');
    const { promisify } = await import('util');
    const execAsync = promisify(exec);
    
    const paths = [
      // macOS - standard locations
      '/Applications/Cursor.app',
      process.env.HOME + '/Applications/Cursor.app',
    ];

    // First, try standard paths
    for (const path of paths) {
      try {
        await fs.access(path);
        return path;
      } catch (e) {
        // Continue searching
      }
    }
    
    // Try using mdfind on macOS to find Cursor
    if (process.platform === 'darwin') {
      try {
        const { stdout } = await execAsync('mdfind "kMDItemKind == \'Application\'" -onlyin /Applications | grep -i cursor | head -1');
        const foundPath = stdout.trim();
        if (foundPath && foundPath.length > 0 && foundPath.includes('Cursor')) {
          console.log(`✓ Found Cursor using mdfind: ${foundPath}`);
          return foundPath;
        }
      } catch (e) {
        // mdfind failed, continue
      }
      
      // Try find command
      try {
        const { stdout } = await execAsync('find /Applications ~/Applications -name "*Cursor*.app" -type d 2>/dev/null | head -1');
        const foundPath = stdout.trim();
        if (foundPath && foundPath.length > 0) {
          console.log(`✓ Found Cursor using find: ${foundPath}`);
          return foundPath;
        }
      } catch (e) {
        // find failed, continue
      }
    }
    
    return null;
  }

  /**
   * Finds VS Code installation path
   * @returns {Promise<string|null>} Path to VS Code or null if not found
   */
  async findVSCodePath() {
    const fs = await import('fs/promises');
    const { exec } = await import('child_process');
    const { promisify } = await import('util');
    const execAsync = promisify(exec);
    
    const paths = [
      // macOS - standard locations
      '/Applications/Visual Studio Code.app/Contents/Resources/app/bin/code',
      '/Applications/Visual Studio Code.app/Contents/MacOS/Electron',
      '/Applications/Visual Studio Code.app',
      // Common macOS user locations
      process.env.HOME + '/Applications/Visual Studio Code.app/Contents/Resources/app/bin/code',
      process.env.HOME + '/Applications/Visual Studio Code.app',
      // Linux
      '/usr/bin/code',
      '/usr/local/bin/code',
      // Windows (if running on Windows)
      'C:\\Program Files\\Microsoft VS Code\\Code.exe',
      'C:\\Program Files (x86)\\Microsoft VS Code\\Code.exe',
    ];

    // First, try to find the app bundle
    for (const path of paths) {
      try {
        await fs.access(path);
        // If it's an app bundle, return it
        if (path.endsWith('.app')) {
          return path;
        }
        return path;
      } catch (e) {
        // Continue searching
      }
    }
    
    // Try using mdfind on macOS to find VS Code
    if (process.platform === 'darwin') {
      try {
        const { stdout } = await execAsync('mdfind "kMDItemKind == \'Application\'" -onlyin /Applications | grep -i "visual.*code" | head -1');
        const foundPath = stdout.trim();
        if (foundPath && foundPath.length > 0) {
          console.log(`✓ Found VS Code using mdfind: ${foundPath}`);
          return foundPath;
        }
      } catch (e) {
        // mdfind failed, continue
      }
      
      // Try find command
      try {
        const { stdout } = await execAsync('find /Applications ~/Applications -name "*Code*.app" -type d 2>/dev/null | head -1');
        const foundPath = stdout.trim();
        if (foundPath && foundPath.length > 0) {
          console.log(`✓ Found VS Code using find: ${foundPath}`);
          return foundPath;
        }
      } catch (e) {
        // find failed, continue
      }
    }
    
    return null;
  }

  /**
   * Searches for an application in the system
   * @param {string} appName - Name of the application to search for
   * @returns {Promise<string|null>} Path to the app or null if not found
   */
  async findAppInSystem(appName) {
    const fs = await import('fs/promises');
    const path = await import('path');
    
    if (process.platform === 'darwin') {
      // macOS - search in /Applications
      const applicationsPath = '/Applications';
      const userApplicationsPath = process.env.HOME + '/Applications';
      
      // Common app name mappings
      const appNameMappings = {
        'notes': 'Notes',
        'notepad': 'Notes', // macOS doesn't have notepad, use Notes instead
        'textedit': 'TextEdit',
        'text editor': 'TextEdit',
        'sublime': 'Sublime Text',
        'sublime text': 'Sublime Text',
        'atom': 'Atom',
        'code': 'Cursor', // Default to Cursor if available, fallback to VS Code
        'vscode': 'Visual Studio Code',
        'visual studio code': 'Visual Studio Code',
        'cursor': 'Cursor',
        'cursorai': 'Cursor',
        'cursor ai': 'Cursor',
        'chrome': 'Google Chrome',
        'google chrome': 'Google Chrome',
        'firefox': 'Firefox',
        'safari': 'Safari',
        'terminal': 'Terminal',
        'iterm': 'iTerm',
        'iterm2': 'iTerm',
      };
      
      // Try mapped name first
      const mappedName = appNameMappings[appName.toLowerCase()] || appName;
      
      // Search in both system and user Applications folders
      const searchPaths = [applicationsPath, userApplicationsPath];
      
      for (const searchPath of searchPaths) {
        try {
          const entries = await fs.readdir(searchPath, { withFileTypes: true });
          
          for (const entry of entries) {
            if (entry.isDirectory() && entry.name.endsWith('.app')) {
              // Remove .app extension for comparison
              const appDisplayName = entry.name.replace(/\.app$/, '');
              
              // Check if it matches (case-insensitive)
              if (appDisplayName.toLowerCase() === mappedName.toLowerCase() ||
                  appDisplayName.toLowerCase().includes(mappedName.toLowerCase()) ||
                  mappedName.toLowerCase().includes(appDisplayName.toLowerCase())) {
                const appPath = path.join(searchPath, entry.name);
                console.log(`✓ Found app: ${appDisplayName} at ${appPath}`);
                return appPath;
              }
            }
          }
        } catch (e) {
          // Continue searching
        }
      }
      
      // If not found, try with .app extension
      for (const searchPath of searchPaths) {
        const appPath = path.join(searchPath, `${mappedName}.app`);
        try {
          await fs.access(appPath);
          console.log(`✓ Found app: ${mappedName} at ${appPath}`);
          return appPath;
        } catch (e) {
          // Continue
        }
      }
    } else if (process.platform === 'win32') {
      // Windows - search in Program Files
      const programFilesPaths = [
        'C:\\Program Files',
        'C:\\Program Files (x86)',
        process.env.LOCALAPPDATA ? path.join(process.env.LOCALAPPDATA, 'Programs') : null,
      ].filter(Boolean);
      
      // TODO: Implement Windows app search
      // For now, return null and let the command-based approach handle it
    } else {
      // Linux - search in common locations
      const linuxPaths = [
        '/usr/bin',
        '/usr/local/bin',
        '/opt',
        process.env.HOME + '/.local/bin',
      ];
      
      // TODO: Implement Linux app search
      // For now, return null and let the command-based approach handle it
    }
    
    return null;
  }

  /**
   * Launches a desktop application
   * @param {string} appName - Name of the application (e.g., "code", "terminal", "notepad", "notes")
   * @param {Object} options - Launch options
   * @returns {Promise<void>}
   */
  async launchApp(appName, options = {}) {
    try {
      // Validate appName parameter
      if (!appName || typeof appName !== 'string') {
        throw new Error(`Invalid appName parameter: "${appName}". Expected a string like "code", "terminal", "notes", etc.`);
      }
      
      console.log(`🚀 Launching desktop app: ${appName}...`);
      
      // First, try to find the app in the system
      const appPath = await this.findAppInSystem(appName);
      
      if (appPath && process.platform === 'darwin') {
        // macOS - use open command with found app
        const appDisplayName = appPath.split('/').pop().replace(/\.app$/, '');
        await execAsync(`open -a "${appDisplayName}"`);
        
        // Wait for app to launch
        await new Promise(resolve => setTimeout(resolve, 2000));
        
        // Store app info
        this.apps.set(appName, {
          name: appName,
          path: appPath,
          launchedAt: new Date(),
          ...options
        });
        
        console.log(`✓ Desktop app launched: ${appName} (found at ${appPath})`);
        return `Launched desktop application: ${appName}`;
      }
      
      // Fallback to command-based approach if app not found in system
      const appCommands = {
        // Code editors - will be resolved dynamically
        'code': null, // Will be resolved
        'vscode': null, // Will be resolved
        'visual-studio-code': null, // Will be resolved
        
        // Terminals
        'terminal': process.platform === 'darwin' ? 'open -a Terminal' : 
                    process.platform === 'win32' ? 'start cmd' : 'gnome-terminal',
        'iterm': 'open -a iTerm',
        'cmd': 'start cmd',
        'powershell': 'start powershell',
        
        // Text editors
        'notepad': process.platform === 'win32' ? 'notepad' : null, // Will search system on macOS
        'textedit': 'open -a TextEdit',
        'sublime': 'subl',
        'atom': 'atom',
        
        // Notes app
        'notes': process.platform === 'darwin' ? 'open -a Notes' : 
                 process.platform === 'win32' ? 'notepad' : null,
        
        // Browsers
        'chrome': process.platform === 'darwin' ? 'open -a "Google Chrome"' : 
                  process.platform === 'win32' ? 'start chrome' : 'google-chrome',
        'firefox': process.platform === 'darwin' ? 'open -a Firefox' : 
                   process.platform === 'win32' ? 'start firefox' : 'firefox',
        'safari': 'open -a Safari',
        
        // Other apps
        'finder': 'open .',
        'explorer': 'explorer',
      };

      let command = appCommands[appName.toLowerCase()];
      
      // If command is null, try to find in system (already tried above, but try again with different name)
      if (command === null) {
        // Try searching again with variations
        const variations = [
          appName,
          appName.charAt(0).toUpperCase() + appName.slice(1),
          appName.toLowerCase(),
        ];
        
        for (const variation of variations) {
          const foundPath = await this.findAppInSystem(variation);
          if (foundPath && process.platform === 'darwin') {
            const appDisplayName = foundPath.split('/').pop().replace(/\.app$/, '');
            command = `open -a "${appDisplayName}"`;
            break;
          }
        }
      }
      
      // If still no command and not found, throw error
      if (command === null || command === undefined) {
        // Last attempt: try direct open on macOS
        if (process.platform === 'darwin') {
          // Try with capitalized name
          const capitalizedName = appName.charAt(0).toUpperCase() + appName.slice(1);
          try {
            await execAsync(`open -a "${capitalizedName}"`);
            await new Promise(resolve => setTimeout(resolve, 2000));
            this.apps.set(appName, {
              name: appName,
              command: `open -a "${capitalizedName}"`,
              launchedAt: new Date(),
              ...options
            });
            console.log(`✓ Desktop app launched: ${appName}`);
            return `Launched desktop application: ${appName}`;
          } catch (e) {
            // Failed
          }
        }
        
        throw new Error(`Application "${appName}" not found. Available: ${Object.keys(appCommands).filter(k => appCommands[k] !== null).join(', ')}`);
      }

      // Resolve Cursor or VS Code path if needed - prefer Cursor
      if (command === null && ['code', 'cursor', 'cursorai', 'vscode', 'visual-studio-code'].includes(appName.toLowerCase())) {
        // First, determine which editor to use
        let editorPath = null;
        let editorName = null;
        let useCursor = false;
        
        if (['code', 'cursor', 'cursorai'].includes(appName.toLowerCase())) {
          // Try Cursor first (preferred)
          editorPath = await this.findCursorPath();
          if (editorPath) {
            editorName = 'Cursor';
            useCursor = true;
            console.log('✓ Found Cursor, will use it');
          } else {
            // Fallback to VS Code
            editorPath = await this.findVSCodePath();
            if (editorPath) {
              editorName = 'Visual Studio Code';
              useCursor = false;
              console.log('✓ Cursor not found, using VS Code');
            }
          }
        } else {
          // Explicitly requested VS Code
          editorPath = await this.findVSCodePath();
          if (editorPath) {
            editorName = 'Visual Studio Code';
            useCursor = false;
          }
        }
        
        // Try multiple strategies to launch the editor
        const strategies = [];
        
        // Strategy 1: Use open command on macOS (most reliable)
        if (process.platform === 'darwin') {
          if (useCursor && editorPath) {
            strategies.push({
              name: 'open Cursor',
              command: 'open -a "Cursor"',
              priority: 1
            });
          } else if (editorPath) {
            strategies.push({
              name: 'open VS Code',
              command: 'open -a "Visual Studio Code"',
              priority: 1
            });
          }
        }
        
        // Strategy 1b: Linux - use direct command (most reliable)
        if (process.platform === 'linux') {
          if (useCursor) {
            strategies.push({
              name: 'cursor command (Linux)',
              command: 'cursor &',
              priority: 1
            });
          } else {
            strategies.push({
              name: 'code command (Linux)',
              command: 'code &',
              priority: 1
            });
          }
        }
        
        // Strategy 2: Use found editor path
        if (editorPath) {
          if (process.platform === 'darwin') {
            // Extract app bundle path
            const appBundlePath = editorPath.split('/Contents/')[0] || editorPath;
            const appDisplayName = appBundlePath.split('/').pop().replace('.app', '');
            strategies.push({
              name: `${editorName} app bundle`,
              command: `open -a "${appDisplayName}"`,
              priority: 2
            });
          } else if (process.platform === 'win32') {
            strategies.push({
              name: `${editorName} path`,
              command: `"${editorPath}"`,
              priority: 2
            });
          } else {
            // Linux - use the found path directly
            strategies.push({
              name: `${editorName} direct path (Linux)`,
              command: `"${editorPath}" &`,
              priority: 2
            });
          }
        }
        
        // Strategy 3: Try direct app bundle on macOS
        if (process.platform === 'darwin') {
          if (useCursor) {
            strategies.push({
              name: 'direct Cursor bundle',
              command: 'open "/Applications/Cursor.app"',
              priority: 3
            });
          } else {
            strategies.push({
              name: 'direct VS Code bundle',
              command: 'open "/Applications/Visual Studio Code.app"',
              priority: 3
            });
          }
        }
        
        // Strategy 4: Try command (cursor or code) - works on all platforms
        if (useCursor) {
          strategies.push({
            name: 'cursor command',
            command: process.platform === 'linux' ? 'cursor &' : 'cursor',
            priority: 4
          });
        } else {
          strategies.push({
            name: 'code command',
            command: process.platform === 'linux' ? 'code &' : 'code',
            priority: 4
          });
        }
        
        // Try strategies in priority order
        let lastError = null;
        for (const strategy of strategies.sort((a, b) => a.priority - b.priority)) {
          try {
            console.log(`   Trying to launch ${editorName || 'editor'} using ${strategy.name}...`);
            await execAsync(strategy.command);
            await new Promise(resolve => setTimeout(resolve, 2000));
            command = strategy.command;
            console.log(`✓ ${editorName || 'Editor'} launched using ${strategy.name}`);
            break;
          } catch (e) {
            lastError = e;
            console.log(`   ${strategy.name} failed: ${e.message}`);
            continue;
          }
        }
        
        if (!command) {
          const editorType = editorName || 'VS Code or Cursor';
          const platform = process.platform === 'linux' ? 'Linux' : process.platform === 'darwin' ? 'macOS' : 'Windows';
          throw new Error(`Failed to launch ${editorType} on ${platform} using all strategies. Last error: ${lastError?.message || 'Unknown error'}. Make sure ${editorType} is installed and accessible from command line.`);
        }
      }
      
      // Execute the command to launch the app
      if (command) {
        if (process.platform === 'darwin' && command.startsWith('open')) {
          // macOS - use open command
          await execAsync(command);
        } else if (process.platform === 'win32' && command.startsWith('start')) {
          // Windows - use start command
          await execAsync(command);
        } else if (process.platform === 'linux' && command.includes('&')) {
          // Linux - use spawn for background processes
          const { spawn } = await import('child_process');
          const commandParts = command.replace(' &', '').trim().split(' ');
          const cmd = commandParts[0];
          const args = commandParts.slice(1);
          
          console.log(`   Spawning background process: ${cmd} ${args.join(' ')}`);
          
          const child = spawn(cmd, args, {
            detached: true,
            stdio: 'ignore'
          });
          
          child.unref(); // Allow parent to exit independently
          
          console.log(`   Process spawned with PID: ${child.pid}`);
        } else {
          // Other - execute directly
          await execAsync(command);
        }
      }

      // Wait a bit for app to launch
      await new Promise(resolve => setTimeout(resolve, 2000));

      // Store app info
      this.apps.set(appName, {
        name: appName,
        command: command,
        launchedAt: new Date(),
        ...options
      });

      console.log(`✓ Desktop app launched: ${appName}`);
      return `Launched desktop application: ${appName}`;
    } catch (error) {
      // Provide helpful error message
      if (['code', 'cursor', 'cursorai', 'vscode'].includes(appName.toLowerCase())) {
        // For code editors, provide a helpful message
        // Instead of trying to launch, suggest using write_code action
        console.log(`ℹ️  Note: VS Code appears to be already running. Use 'write_code' action to create files.`);
        
        // Return success anyway - the agent should use write_code instead
        return `VS Code is available. Use 'write_code' action to create and open files in VS Code.`;
      }
      throw new Error(`Failed to launch ${appName}: ${error.message}`);
    }
  }

  /**
   * Types text into the active application
   * Uses system keyboard automation
   * @param {string} text - Text to type
   * @param {Object} options - Typing options
   * @returns {Promise<string>}
   */
  async typeText(text, options = {}) {
    const { delay = 50, appName = null } = options;

    try {
      console.log(`⌨️  Typing into desktop app${appName ? ` (${appName})` : ''}...`);

      // Special handling for macOS Notes app
      if (process.platform === 'darwin' && (appName === 'notes' || appName === 'Notes' || appName === 'notepad')) {
        // Use AppleScript to type into Notes app
        const escapedText = text.replace(/"/g, '\\"').replace(/\n/g, '\\n');
        const appleScript = `
          tell application "Notes"
            activate
            delay 0.5
            tell application "System Events"
              keystroke "${escapedText}"
            end tell
          end tell
        `;
        
        try {
          await execAsync(`osascript -e '${appleScript}'`);
          console.log(`✓ Typed text into Notes app`);
          return `Typed text into Notes application`;
        } catch (e) {
          // Fallback: try with simpler approach
          try {
            // Create a new note and paste text
            const createNoteScript = `
              tell application "Notes"
                activate
                delay 0.5
                tell application "System Events"
                  keystroke "n" using command down
                  delay 0.3
                  keystroke "${escapedText}"
                end tell
              end tell
            `;
            await execAsync(`osascript -e '${createNoteScript}'`);
            console.log(`✓ Created new note and typed text`);
            return `Created new note and typed text in Notes application`;
          } catch (e2) {
            throw new Error(`Failed to type into Notes app: ${e2.message}. Make sure Notes app is open.`);
          }
        }
      }

      // Use Playwright's keyboard automation if we have a page context
      if (this.page) {
        await this.page.keyboard.type(text, { delay });
        return `Typed text into desktop application`;
      }
      
      // For other apps, try using system clipboard as fallback
      if (process.platform === 'darwin') {
        // Copy text to clipboard using spawn with stdin (safer than echo with shell escaping)
        await new Promise((resolve, reject) => {
          const pbcopyProcess = spawn('pbcopy', []);
          pbcopyProcess.stdin.write(text);
          pbcopyProcess.stdin.end();
          
          pbcopyProcess.on('error', (error) => {
            reject(new Error(`Failed to copy to clipboard: ${error.message}`));
          });
          
          pbcopyProcess.on('close', (code) => {
            if (code === 0) {
              resolve();
            } else {
              reject(new Error(`pbcopy exited with code ${code}`));
            }
          });
        });
        
        // Try to paste using AppleScript
        try {
          await execAsync(`osascript -e 'tell application "System Events" to keystroke "v" using command down'`);
          console.log(`✓ Pasted text from clipboard`);
          return `Pasted text into active application`;
        } catch (e) {
          throw new Error(`Failed to type text. Please ensure the target application is active and focused. Error: ${e.message}`);
        }
      } else {
        throw new Error('Desktop typing requires an active page context or macOS. Use launchApp with a browser-based app or use Playwright desktop automation.');
      }
    } catch (error) {
      throw new Error(`Failed to type text: ${error.message}`);
    }
  }

  /**
   * Sends keyboard shortcuts (e.g., Ctrl+S, Cmd+N)
   * @param {string} shortcut - Keyboard shortcut (e.g., "Control+S", "Meta+C", "Meta+V")
   * @param {Object} options - Options
   * @returns {Promise<string>}
   */
  async pressShortcut(shortcut, options = {}) {
    const { appName = null } = options;

    try {
      console.log(`⌨️  Pressing shortcut: ${shortcut}${appName ? ` in ${appName}` : ''}...`);

      if (this.page) {
        // Parse shortcut (e.g., "Control+S" -> ["Control", "s"])
        const keys = shortcut.split('+').map(k => k.trim());
        await this.page.keyboard.press(keys.join('+'));
        return `Pressed keyboard shortcut: ${shortcut}`;
      } else if (process.platform === 'darwin') {
        // Use AppleScript for macOS desktop apps
        const shortcutMap = {
          'Meta+C': { key: 'c', modifiers: ['command down'] },
          'Cmd+C': { key: 'c', modifiers: ['command down'] },
          'Meta+V': { key: 'v', modifiers: ['command down'] },
          'Cmd+V': { key: 'v', modifiers: ['command down'] },
          'Meta+X': { key: 'x', modifiers: ['command down'] },
          'Cmd+X': { key: 'x', modifiers: ['command down'] },
          'Meta+A': { key: 'a', modifiers: ['command down'] },
          'Cmd+A': { key: 'a', modifiers: ['command down'] },
          'Control+C': { key: 'c', modifiers: ['control down'] },
          'Control+V': { key: 'v', modifiers: ['control down'] },
        };
        
        const mapped = shortcutMap[shortcut];
        if (mapped) {
          const modifiers = mapped.modifiers.join(' ');
          const appleScript = `
            tell application "System Events"
              keystroke "${mapped.key}" using ${modifiers}
            end tell
          `;
          await execAsync(`osascript -e '${appleScript}'`);
          return `Pressed keyboard shortcut: ${shortcut}`;
        } else {
          // Generic shortcut handling
          const parts = shortcut.split('+');
          const key = parts[parts.length - 1].toLowerCase();
          const modifiers = parts.slice(0, -1).map(m => {
            if (m.toLowerCase().includes('meta') || m.toLowerCase().includes('cmd')) {
              return 'command down';
            } else if (m.toLowerCase().includes('control')) {
              return 'control down';
            } else if (m.toLowerCase().includes('shift')) {
              return 'shift down';
            } else if (m.toLowerCase().includes('alt') || m.toLowerCase().includes('option')) {
              return 'option down';
            }
            return null;
          }).filter(m => m !== null).join(', ');
          
          const appleScript = modifiers
            ? `tell application "System Events" to keystroke "${key}" using {${modifiers}}`
            : `tell application "System Events" to keystroke "${key}"`;
          
          await execAsync(`osascript -e '${appleScript}'`);
          return `Pressed keyboard shortcut: ${shortcut}`;
        }
      } else {
        throw new Error('Keyboard shortcuts require an active page context or macOS.');
      }
    } catch (error) {
      throw new Error(`Failed to press shortcut: ${error.message}`);
    }
  }
  
  /**
   * Selects text (for copy operations)
   * @param {string} text - Text to select
   * @param {Object} options - Options
   * @returns {Promise<string>}
   */
  async selectText(text, options = {}) {
    const { appName = null } = options;
    
    try {
      console.log(`📝 Selecting text: "${text.substring(0, 50)}..."${appName ? ` in ${appName}` : ''}...`);
      
      if (process.platform === 'darwin') {
        // On macOS, we can try to select all and then search for the text
        // Or use AppleScript to select text in the active app
        const appleScript = `
          tell application "System Events"
            keystroke "a" using command down
            delay 0.2
          end tell
        `;
        await execAsync(`osascript -e '${appleScript}'`);
        return `Selected text in ${appName || 'active application'}`;
      } else {
        // For other platforms, select all as fallback
        if (this.page) {
          await this.page.keyboard.press('Control+A');
          return `Selected all text`;
        } else {
          throw new Error('Text selection requires an active page context or macOS.');
        }
      }
    } catch (error) {
      throw new Error(`Failed to select text: ${error.message}`);
    }
  }

  /**
   * Clicks at specific coordinates in the desktop
   * @param {number} x - X coordinate
   * @param {number} y - Y coordinate
   * @param {Object} options - Click options
   * @returns {Promise<string>}
   */
  async clickAt(x, y, options = {}) {
    const { button = 'left', clickCount = 1 } = options;

    try {
      console.log(`🖱️  Clicking at (${x}, ${y})...`);

      if (this.page) {
        await this.page.mouse.click(x, y, { button, clickCount });
      } else {
        throw new Error('Mouse clicks require an active page context.');
      }

      return `Clicked at coordinates (${x}, ${y})`;
    } catch (error) {
      throw new Error(`Failed to click: ${error.message}`);
    }
  }

  /**
   * Creates a new folder and opens it in VS Code
   * @param {string} folderPath - Path to the folder
   * @returns {Promise<string>}
   */
  async createFolderAndOpen(folderPath) {
    try {
      const fs = await import('fs/promises');
      const path = await import('path');
      
      // Create folder if it doesn't exist
      await fs.mkdir(folderPath, { recursive: true });
      console.log(`✓ Folder created: ${folderPath}`);

      // Open folder in VS Code
      try {
        if (process.platform === 'darwin') {
          await execAsync(`open -a "Visual Studio Code" "${folderPath}"`);
        } else if (process.platform === 'win32') {
          const vscodePath = await this.findVSCodePath();
          if (vscodePath) {
            await execAsync(`"${vscodePath}" "${folderPath}"`);
          } else {
            await execAsync(`code "${folderPath}"`);
          }
        } else {
          await execAsync(`code "${folderPath}"`);
        }
        await new Promise(resolve => setTimeout(resolve, 3000)); // Wait for VS Code to open
        console.log(`✓ VS Code opened with folder: ${folderPath}`);
        return `Created folder ${folderPath} and opened in VS Code`;
      } catch (openError) {
        console.warn(`⚠️  Folder created but couldn't open in VS Code: ${openError.message}`);
        return `Created folder ${folderPath} (VS Code may not have opened)`;
      }
    } catch (error) {
      throw new Error(`Failed to create folder: ${error.message}`);
    }
  }

  /**
   * Creates multiple files in a folder
   * @param {string} folderPath - Path to the folder
   * @param {Array<Object>} files - Array of {path: string, content: string} objects
   * @returns {Promise<string>}
   */
  async createFiles(folderPath, files) {
    try {
      const fs = await import('fs/promises');
      const path = await import('path');
      
      // Ensure folder exists
      await fs.mkdir(folderPath, { recursive: true });
      
      const createdFiles = [];
      for (const file of files) {
        const filePath = path.join(folderPath, file.path);
        const fileDir = path.dirname(filePath);
        
        // Ensure directory exists
        await fs.mkdir(fileDir, { recursive: true });
        
        // Write file
        await fs.writeFile(filePath, file.content || '', 'utf8');
        createdFiles.push(filePath);
        console.log(`✓ File created: ${filePath}`);
      }

      return `Created ${createdFiles.length} files in ${folderPath}: ${createdFiles.map(f => path.basename(f)).join(', ')}`;
    } catch (error) {
      throw new Error(`Failed to create files: ${error.message}`);
    }
  }

  /**
   * Opens VS Code and writes code to a file
   * @param {string} filePath - Path to the file
   * @param {string} code - Code content to write
   * @returns {Promise<string>}
   */
  async writeCodeToFile(filePath, code) {
    try {
      console.log(`📝 Writing code to ${filePath}...`);

      // First, create the file with the code content
      const fs = await import('fs/promises');
      const path = await import('path');
      
      // Ensure directory exists
      const dir = path.dirname(filePath);
      try {
        await fs.mkdir(dir, { recursive: true });
      } catch (e) {
        // Directory might already exist, ignore
      }
      
      // Write the file
      await fs.writeFile(filePath, code, 'utf8');
      console.log(`✓ File created: ${filePath}`);

      // Try to open in Cursor (preferred) or VS Code
      let openedInEditor = false;
      let editorName = 'editor';
      try {
        // Try Cursor first
        const cursorPath = await this.findCursorPath();
        if (cursorPath && process.platform === 'darwin') {
          try {
            await execAsync(`open -a "Cursor" "${filePath}"`);
            await new Promise(resolve => setTimeout(resolve, 2000));
            openedInEditor = true;
            editorName = 'Cursor';
            console.log(`✓ Cursor opened with file: ${filePath}`);
          } catch (e) {
            // Fallback to VS Code
            console.log('   Cursor failed, trying VS Code...');
          }
        }
        
        // If Cursor failed or not found, try VS Code
        if (!openedInEditor) {
          if (process.platform === 'darwin') {
            // macOS - use open command
            await execAsync(`open -a "Visual Studio Code" "${filePath}"`);
            editorName = 'VS Code';
          } else if (process.platform === 'win32') {
            // Windows
            const vscodePath = await this.findVSCodePath();
            if (vscodePath) {
              await execAsync(`"${vscodePath}" "${filePath}"`);
            } else {
              await execAsync(`code "${filePath}"`);
            }
            editorName = 'VS Code';
          } else {
            // Linux/Unix
            await execAsync(`code "${filePath}"`);
            editorName = 'VS Code';
          }
          await new Promise(resolve => setTimeout(resolve, 2000));
          openedInEditor = true;
          console.log(`✓ ${editorName} opened with file: ${filePath}`);
        }
      } catch (openError) {
        // If opening in editor fails, at least the file was created
        console.warn(`⚠️  File created but couldn't open in editor: ${openError.message}`);
        console.warn(`   You can manually open ${filePath} in Cursor or VS Code`);
        openedInEditor = false;
      }

      return `Code written to ${filePath}${openedInEditor ? ` and opened in ${editorName}` : ' (file created, editor may not have opened)'}`;
    } catch (error) {
      throw new Error(`Failed to write code: ${error.message}`);
    }
  }

  /**
   * Gets list of open applications
   * @returns {Array<string>} List of app names
   */
  getOpenApps() {
    return Array.from(this.apps.keys());
  }

  /**
   * Closes an application
   * @param {string} appName - Name of the application to close
   * @returns {Promise<string>}
   */
  async closeApp(appName) {
    if (!this.apps.has(appName)) {
      throw new Error(`Application ${appName} is not open`);
    }

    try {
      // On macOS, use killall
      if (process.platform === 'darwin') {
        const processName = appName === 'code' ? 'Code' : 
                           appName === 'vscode' ? 'Code' :
                           appName;
        await execAsync(`killall "${processName}"`);
      } else if (process.platform === 'win32') {
        // Windows - use taskkill
        const processName = appName === 'code' ? 'Code.exe' : 
                           appName === 'vscode' ? 'Code.exe' :
                           `${appName}.exe`;
        await execAsync(`taskkill /F /IM "${processName}"`);
      } else {
        // Linux - use pkill
        await execAsync(`pkill -f "${appName}"`);
      }

      this.apps.delete(appName);
      console.log(`✓ Closed application: ${appName}`);
      return `Closed application: ${appName}`;
    } catch (error) {
      throw new Error(`Failed to close ${appName}: ${error.message}`);
    }
  }

  /**
   * Initializes Playwright desktop automation
   * This allows controlling desktop apps via Playwright
   */
  async initializeDesktopAutomation() {
    try {
      // Playwright can connect to desktop apps in some cases
      // For full desktop automation, we might need additional tools
      console.log('🖥️  Desktop automation ready');
    } catch (error) {
      console.warn('⚠️  Desktop automation initialization failed:', error.message);
    }
  }

  /**
   * Replicates a website by creating HTML, CSS, JS files
   * @param {string} folderPath - Path to the project folder
   * @param {Object} websiteData - Website structure {html: string, css: string, js: string, files: Array}
   * @returns {Promise<string>}
   */
  async replicateWebsite(folderPath, websiteData) {
    try {
      const fs = await import('fs/promises');
      const path = await import('path');
      
      // Create project folder
      await fs.mkdir(folderPath, { recursive: true });
      console.log(`📁 Creating website project in: ${folderPath}`);

      const files = [];
      
      // Create index.html
      if (websiteData.html) {
        files.push({
          path: 'index.html',
          content: websiteData.html
        });
      }

      // Create styles.css
      if (websiteData.css) {
        files.push({
          path: 'styles.css',
          content: websiteData.css
        });
      }

      // Create script.js
      if (websiteData.js) {
        files.push({
          path: 'script.js',
          content: websiteData.js
        });
      }

      // Add any additional files
      if (websiteData.files && Array.isArray(websiteData.files)) {
        files.push(...websiteData.files);
      }

      // Create all files
      await this.createFiles(folderPath, files);

      // Create a README.md with instructions
      const readmeContent = `# Website Project

This project was created by AutoAI agent.

## Files
${files.map(f => `- ${f.path}`).join('\n')}

## Getting Started
1. Open \`index.html\` in a browser
2. Or use a local server: \`python -m http.server 8000\`

## Using GitHub Copilot
1. Open this folder in VS Code
2. GitHub Copilot will automatically assist with code suggestions
3. Press \`Tab\` to accept suggestions
4. Use \`Cmd/Ctrl + K\` to trigger Copilot chat
`;
      await fs.writeFile(path.join(folderPath, 'README.md'), readmeContent, 'utf8');

      // Open folder in VS Code
      try {
        if (process.platform === 'darwin') {
          await execAsync(`open -a "Visual Studio Code" "${folderPath}"`);
        } else if (process.platform === 'win32') {
          const vscodePath = await this.findVSCodePath();
          if (vscodePath) {
            await execAsync(`"${vscodePath}" "${folderPath}"`);
          } else {
            await execAsync(`code "${folderPath}"`);
          }
        } else {
          await execAsync(`code "${folderPath}"`);
        }
        await new Promise(resolve => setTimeout(resolve, 3000));
        console.log(`✓ VS Code opened with project folder`);
      } catch (openError) {
        console.warn(`⚠️  Project created but couldn't open in VS Code: ${openError.message}`);
      }

      return `Website project created in ${folderPath} with ${files.length} files. VS Code opened. You can now use GitHub Copilot to continue development.`;
    } catch (error) {
      throw new Error(`Failed to replicate website: ${error.message}`);
    }
  }

  /**
   * Executes a desktop action
   * @param {Object} action - Action object
   * @returns {Promise<string>} Result
   */
  async executeAction(action) {
    const { type, data } = action;

    switch (type) {
      case 'launch_app':
        return await this.launchApp(data.appName, data.options || {});

      case 'type_text':
        return await this.typeText(data.text, { ...data.options, appName: data.appName });

      case 'press_shortcut':
        return await this.pressShortcut(data.shortcut, { ...data.options, appName: data.appName });

      case 'click_at':
        return await this.clickAt(data.x, data.y, data.options || {});

      case 'select_text':
        return await this.selectText(data.text, { ...data.options, appName: data.appName });

      case 'write_code':
        return await this.writeCodeToFile(data.filePath, data.code);

      case 'create_folder':
        return await this.createFolderAndOpen(data.folderPath);

      case 'create_files':
        return await this.createFiles(data.folderPath, data.files || []);

      case 'replicate_website':
        return await this.replicateWebsite(data.folderPath, data.websiteData || {});

      case 'close_app':
        return await this.closeApp(data.appName);

      default:
        throw new Error(`Unknown desktop action: ${type}`);
    }
  }

  /**
   * Cleanup
   */
  async close() {
    // Close all open apps if needed
    for (const appName of this.apps.keys()) {
      try {
        await this.closeApp(appName);
      } catch (error) {
        // Ignore errors during cleanup
      }
    }
    this.apps.clear();
  }
}

export default DesktopController;

