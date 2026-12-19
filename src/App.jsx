/**
 * Main Application Component for SUSTAIN Web App
 * 
 * This component manages the overall state and layout of the SUSTAIN web application,
 * including chat interactions, settings, and CO₂ savings display.
 * 
 * Author: SUSTAIN Development Team
 * Last Modified: Jan 2026
 */

import { useState, useEffect, useRef } from 'react';
import './App.css';
import ChatArea from './components/ChatArea';
import InputArea from './components/InputArea';
import TokenSavings from './components/TokenSavings';
import InfoModal from './components/InfoModal';
import SettingsModal from './components/SettingsModal';
import { log, logError } from './utils/logger';
import MathOptimizer from './utils/MathOptimizer';
import { chatFilename, downloadText, formatChatTranscript, hasConversation } from './utils/chatExport';

// The longest message the server takes (MAX_INPUT_LENGTH in server/routes/sustain.js)
const MAX_MESSAGE_LENGTH = 1000;

const App = () => {
  /**
   * Main App component for SUSTAIN Web Application.
   * 
   * @returns {JSX.Element} The rendered App component.
   */
  const [messages, setMessages] = useState([]);
  // Bumped by Clear Chat. A reply that arrives after a clear belongs to the
  // old conversation, so it is dropped instead of reappearing in the new one.
  const chatGenerationRef = useRef(0);
  const [totalPercentageSaved, setTotalPercentageSaved] = useState(0);
  const [messageCount, setMessageCount] = useState(0);
  const [showInfo, setShowInfo] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [darkMode, setDarkMode] = useState(false);
  const [model, setModel] = useState('gpt-3.5-turbo'); // should update model default here... is 3.5-turbo still available?
  const [isMobile, setIsMobile] = useState(false);
  // Where the Express API runs, set at build time. Empty means the same origin
  // as the page. The Azure deployment builds the front end on its own and sets
  // this to the backend's address; for local development use
  // http://localhost:8080, the backend's default port.
  const API_BASE_URL = import.meta.env.REACT_APP_API_BASE_URL || '';

  const mathOptimizer = new MathOptimizer(); 

  useEffect(() => {
    /**
     * Restores dark mode setting from local storage on component mount.
     * 
     * @param {Function} setDarkMode - Function to set dark mode state.
     */
    const savedDarkMode = localStorage.getItem("darkMode") === "true";
    setDarkMode(savedDarkMode);
    log(`Dark mode loaded: ${savedDarkMode}`);
  }, []);

  useEffect(() => {
    /**
     * Checks if the device is mobile based on window width.
     * 
     * @param {Function} setIsMobile - Function to set mobile state.
     */
    const checkIfMobile = () => {
      setIsMobile(window.innerWidth <= 768);
    };

    checkIfMobile();
    window.addEventListener('resize', checkIfMobile);

    return () => {
      window.removeEventListener('resize', checkIfMobile);
    };
  }, []);

  const handleSendMessage = async (userInput) => {
    /**
     * Handles sending user messages to the SUSTAIN API and updating chat state.
     * 
     * @param {string} userInput - The user's input message.
     */
    // Log sizes, not text: the logger keeps entries in localStorage, and a
    // conversation shouldn't stay on the device after Clear Chat.
    log(`User sent a message (${userInput.length} characters)`);
    const generation = chatGenerationRef.current;
    const clearedSinceSent = () => generation !== chatGenerationRef.current;
  
    // Optimistically update UI
    setMessages(prevMessages => [...prevMessages, { sender: 'You', text: userInput }]);
  
    // Check if the input is a math expression and solve it locally
    if (mathOptimizer.recognizeMath(userInput)) {
      const result = mathOptimizer.solveMath(userInput);
      // Only short-circuit when we actually computed a number; solveMath
      // returns an "Error: ..." string for unparseable input, which should
      // fall through to the normal API path instead of being shown as a result.
      if (typeof result === 'number' && Number.isFinite(result)) {
        setMessages(prevMessages => [
          ...prevMessages,
          { sender: 'SUSTAIN', text: `Math detected! Result: ${result}`, percentageSaved: 100 }
        ]);

        // Update Token Savings
        setTotalPercentageSaved(prevTotal => prevTotal + 100);
        setMessageCount(prevCount => prevCount + 1);

        return;
      }
    }
  
    // Say so instead of sending a message the server would refuse
    if (userInput.trim().length > MAX_MESSAGE_LENGTH) {
      setMessages(prevMessages => [
        ...prevMessages,
        { sender: 'SUSTAIN', text: `That message is too long: SUSTAIN takes up to ${MAX_MESSAGE_LENGTH} characters.`, percentageSaved: 0 }
      ]);
      return;
    }

    try {
      const response = await fetch(`${API_BASE_URL}/api/sustain`, { 
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userInput, model }),
      });
  
      if (!response.ok) throw new Error(`HTTP error! Status: ${response.status}`);
  
      const data = await response.json();
      if (clearedSinceSent()) return;
      const { responseText, percentageSaved } = data;
  
      if (!responseText || typeof percentageSaved !== "number") {
        // Log only what was wrong: the response itself may hold the conversation.
        console.error("Unexpected API response format: expected responseText and a numeric percentageSaved");
        setMessages(prevMessages => [
          ...prevMessages,
          { sender: 'SUSTAIN', text: 'Sorry, I encountered an error processing your request.', percentageSaved: 0 }
        ]);
        return;
      }
  
      setMessages(prevMessages => [
        /**
         * Renders the SUSTAIN response message.
         * 
         * @param {Array} prevMessages - The previous array of messages.
         * @returns {Array} The updated array of messages including the new SUSTAIN response.
         */
        ...prevMessages,
        { sender: 'SUSTAIN', text: responseText, percentageSaved }
      ]);
  
      /**
       * Updates the total token savings and message count.
       * 
       * @param {Function} setTotalPercentageSaved - Function to update total token savings.
       * @param {Function} setMessageCount - Function to update message count.
       */
      
      setTotalPercentageSaved(prevTotal => prevTotal + percentageSaved);
      setMessageCount(prevCount => prevCount + 1);
  
      log(`SUSTAIN responded (${String(responseText).length} characters), tokens saved: ${percentageSaved}%`);
    } catch (error) {
      logError(error);
      console.error('Error sending message:', error);
      if (clearedSinceSent()) return;
      
      setMessages(prevMessages => [
        /**
         * Renders an error message from SUSTAIN.
         * 
         * @param {Array} prevMessages - The previous array of messages.
         * @returns {Array} The updated array of messages including the error message.
         */
        ...prevMessages,
        { sender: 'SUSTAIN', text: 'Sorry, I encountered an error. Please try again.', percentageSaved: 0 }
      ]);
    }
  };

  const handleModelChange = (newModel) => {
    /**
     * Handles changes to the selected AI model.
     * 
     * @param {string} newModel - The newly selected AI model.
     */
    setModel(newModel);
    setMessages(prevMessages => [
      ...prevMessages,
      { sender: 'System', text: `Now using ${newModel}`, system: true }
    ]);
  };

  const handleSaveChat = () => {
    /**
     * Downloads the conversation as a text file (like the desktop app's Save Chat).
     */
    const filename = chatFilename();
    downloadText(formatChatTranscript(messages), filename);
    log(`Chat saved as ${filename}`);
    setMessages(prevMessages => [
      ...prevMessages,
      { sender: 'System', text: `Chat saved as ${filename}`, system: true }
    ]);
  };

  const handleClearChat = () => {
    /**
     * Clears the conversation after the user confirms.
     *
     * @returns {boolean} Whether the chat was cleared.
     */
    if (!window.confirm('Clear the chat? Messages you haven\'t saved will be lost.')) {
      return false;
    }
    chatGenerationRef.current += 1;
    setMessages([{ sender: 'System', text: 'Chat history cleared.', system: true }]);
    log('Chat history cleared');
    return true;
  };

  /**
   * Calculates the average token savings per message.
   * 
   * @type {string|number} averageSavings - The average token savings as a percentage, formatted to two decimal places.
   */
  const averageSavings = messageCount > 0 ? (totalPercentageSaved / messageCount).toFixed(2) : 0;

  if (isMobile) {
    return (
      <div className="overlay">
        <div className="overlay-content">
          <h2>Desktop Only</h2>
          <p>SUSTAIN is only available on desktop. Please visit us on a desktop device.</p>
        </div>
      </div>
    );
  }

  return (
    <div className={`App ${darkMode ? 'dark-mode' : 'light-mode'}`}>
      <header className="App-header">
        <img 
          src={`${import.meta.env.BASE_URL}${darkMode ? 'SUSTAINOriginalWhiteTransparentCropped.png' : 'SUSTAINOriginalBlackTransparentCropped.png'}`} 
          alt="SUSTAIN Logo" 
          className="App-logo" 
        />
        <div className="hint">Ask me: 'What is SUSTAIN?'</div>
        <div className="button-group">
          <button className="Info-button" onClick={() => setShowInfo(true)}>?</button>
          <button className="Settings-button" onClick={() => setShowSettings(true)}>⚙️</button>
        </div>
      </header>

      {/* Chat Area & Input */}
      <ChatArea messages={messages} />
      <InputArea className={darkMode ? 'dark-mode' : 'light-mode'} onSendMessage={handleSendMessage} />
      <TokenSavings averageSavings={averageSavings} />

      {/* Modals */}
      {showInfo && <InfoModal onClose={() => setShowInfo(false)} darkMode={darkMode} />}
      {showSettings && (
        <SettingsModal
          onClose={() => setShowSettings(false)}
          darkMode={darkMode}
          setDarkMode={setDarkMode}
          apiBaseUrl={API_BASE_URL}
          model={model}
          setModel={handleModelChange}
          canManageChat={hasConversation(messages)}
          onSaveChat={handleSaveChat}
          onClearChat={handleClearChat}
        />
      )}
    </div>
  );
};

export default App;
