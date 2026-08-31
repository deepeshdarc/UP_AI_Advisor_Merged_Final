
const { handleChitChat } = require('../services/chitChatHandler');

describe('handleChitChat', () => {
    it('should handle "HI gemini" as a greeting', () => {
        const result = handleChitChat('HI gemini', 'en');
        expect(result).not.toBeNull();
        expect(result.mode).toBe('chit_chat');
        expect(result.reply).toBe('Hello! How can I assist you? You can ask me about any government scheme.');
    });

    it('should handle "hi" as a greeting', () => {
        const result = handleChitChat('hi', 'en');
        expect(result).not.toBeNull();
        expect(result.mode).toBe('chit_chat');
        expect(result.reply).toBe('Hello! How can I assist you? You can ask me about any government scheme.');
    });

    it('should return null for non-greetings', () => {
        const result = handleChitChat('show me schemes', 'en');
        expect(result).toBeNull();
    });
});
