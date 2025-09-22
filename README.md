# vibeCAD - AI-Powered CAD Assistant POC

A proof of concept for an AI-powered CAD assistant that combines JSCad v2 with OpenAI/Anthropic APIs to create 3D models using natural language.

## Features

- **Natural Language to 3D**: Describe what you want to create in plain English
- **Real-time Preview**: Interactive 3D viewer with mouse controls
- **AI Integration**: Support for both Anthropic Claude and OpenAI GPT models
- **STL Export**: Export your creations as STL files for 3D printing
- **Live Code Display**: See the generated JSCad code
- **Bring Your Own Key**: Secure client-side API key storage

## Setup

1. Start the server (no dependencies needed!):
   ```bash
   node simple-proxy.js
   ```

2. Open http://localhost:3000 in your browser
3. Choose your AI provider (Anthropic or OpenAI)
4. Enter your API key
5. Start creating!

## Usage Examples

Try these prompts in the chat:

- "Create a cube with rounded edges"
- "Make a gear with 20 teeth"
- "Design a vase with a spiral pattern"
- "Create a parametric box where I can adjust the dimensions"
- "Make a chess pawn"

## Technical Stack

- **JSCad v2**: For 3D modeling and rendering
- **Anthropic/OpenAI APIs**: For natural language understanding
- **Express.js**: Simple proxy server to handle CORS
- **WebGL**: Hardware-accelerated 3D rendering

## Development Notes

This is a direct POC implementation with:
- Client-side API key storage (localStorage)
- No server/backend required
- CDN-loaded dependencies
- Minimal setup

## Future Considerations

- Mobile app version
- Server abstraction for API calls
- User accounts and billing
- More advanced CAD operations
- Parametric design system
- Version control for designs