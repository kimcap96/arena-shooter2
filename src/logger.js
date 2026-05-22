// =============================================================
// Centralized Logger Module
// Provides structured logging with tags and context.
// =============================================================

const logger = {
  // Info level - general flow information
  info: (tag, message, data = null) => {
    const timestamp = new Date().toISOString();
    if (data) {
      console.log(`[${timestamp}] [${tag}] ${message}`, data);
    } else {
      console.log(`[${timestamp}] [${tag}] ${message}`);
    }
  },

  // Warn level - potentially problematic situations
  warn: (tag, message, data = null) => {
    const timestamp = new Date().toISOString();
    if (data) {
      console.warn(`[${timestamp}] [${tag}] ⚠️  ${message}`, data);
    } else {
      console.warn(`[${timestamp}] [${tag}] ⚠️  ${message}`);
    }
  },

  // Error level - error conditions
  error: (tag, message, error = null) => {
    const timestamp = new Date().toISOString();
    if (error && error.stack) {
      console.error(`[${timestamp}] [${tag}] ❌ ${message}`);
      console.error(`   ${error.message}`);
      console.error(`   ${error.stack}`);
    } else if (error) {
      console.error(`[${timestamp}] [${tag}] ❌ ${message}`, error);
    } else {
      console.error(`[${timestamp}] [${tag}] ❌ ${message}`);
    }
  },

  // Debug level - detailed debug info (can be toggled)
  debug: (tag, message, data = null) => {
    if (process.env.DEBUG !== 'true') return;
    const timestamp = new Date().toISOString();
    if (data) {
      console.log(`[${timestamp}] [${tag}] 🔍 ${message}`, data);
    } else {
      console.log(`[${timestamp}] [${tag}] 🔍 ${message}`);
    }
  },

  // Success level - operation completed successfully
  success: (tag, message, data = null) => {
    const timestamp = new Date().toISOString();
    if (data) {
      console.log(`[${timestamp}] [${tag}] ✅ ${message}`, data);
    } else {
      console.log(`[${timestamp}] [${tag}] ✅ ${message}`);
    }
  },
};

module.exports = logger;
