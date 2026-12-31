# 🌱 SUSTAIN: The Environmentally-Friendly AI 🌱

<picture>
  <source srcset="SUSTAINOriginalWhiteTransparentCropped.png" media="(prefers-color-scheme: dark)">
  <img src="SUSTAINOriginalBlackTransparentCropped.png" alt="SUSTAIN logo">
</picture>

![The web app answering two math questions locally, with 100% token savings](docs/screenshot.png)

## Overview
SUSTAIN is an environmentally-friendly, token-optimized AI wrapper designed to reduce compute costs and increase productivity. By filtering out irrelevant words and phrases from prompts, SUSTAIN minimizes the number of tokens sent to and received from the AI, saving energy and boosting performance.

Our mission is to deliver a sustainable, high-efficiency alternative to major large language models (LLMs) while maintaining powerful AI-driven results.🔋

---

## Run it locally

You need Node.js and an OpenAI API key.

```bash
npm install
cp server/.env.example server/.env     # then set OPENAI_API_KEY
cp .env.example .env                   # then set REACT_APP_API_BASE_URL=http://localhost:8080
(cd server && node app.js)             # API on port 8080; run it from server/ so it finds server/.env
npm run dev                            # in a second terminal: web app on port 3000
```

Without an OpenAI key, math questions still work, because the server answers them itself. Run the tests with `npm test`. For what is kept out of this repository, see `fordevs.txt`.

| Server variable | Default | What it does |
|---|---|---|
| `SUSTAIN_MAX_TOKENS` | `100` | Longest response, in tokens |
| `RATE_LIMIT_MAX`, `RATE_LIMIT_WINDOW_MS` | `30`, `60000` | Requests allowed per time window |

---

## Why SUSTAIN?

### **Environmental Sustainability**
- Traditional AI systems expend significant energy processing large amounts of token data, much of which is redundant or irrelevant (e.g., greetings, fillers, politeness).
- SUSTAIN significantly reduces token usage, minimizing the carbon footprint of AI queries.
- By promoting shorter, optimized inputs and outputs, SUSTAIN contributes to a greener AI ecosystem.

### **Enhanced Productivity**
- Get results faster with condensed, actionable responses.
- Eliminate unnecessary verbose outputs by default, with the option to expand details when needed.

SUSTAIN is a powerful, straight-to-the-point professional AI assistant.


---

## Features

### **1. Token Optimization Pipeline**
- Preprocesses user prompts to filter out unnecessary words (e.g., "Hello," "Thank you," etc.) and retain only the core intent.
- Example Conversion:  
  - **Input:** "Could you kindly explain machine learning? Thank you!" 
  - **Refined input**: "explain machine learning"

### **2. Short-Form AI Responses**
- Limits responses to concise, actionable outputs using optimized `max_tokens` settings.
- Example Output:
  - **Refined input**: "explain machine learning"
  - **Output:** "Machine learning is a field of AI that trains computers to learn patterns from data." 

### **3. Environmentally-Aware Feedback**
- Track token savings and display eco-friendly metrics to users.
- Example:
  - Token savings: 50%
  - You have saved: 0.0023 kWh of power and 0.0009 kg of CO₂ emissions

### **4. Hosted on Microsoft Azure**
- Leverages Azure's infrastructure ensuring reliable, secure, and scalable performance.
- Seamless integration with other Azure services for extended functionality.
- Regular updates and maintenance provided by Azure's robust support system.

---

## Roadmap
- [x] Provide additional eco-feedback on overall token savings
- [x] Enhance the GUI with more user-friendly features and customization options
- [x] Convert to web app and deploy on Azure
- [ ] Implement caching for frequently requested queries to reduce API calls
- [x] Implement math optimization pipeline
- [ ] Implement dynamic summarization based on context length
- [ ] Convert to Android, iOS apps (early prototypes exist, without the token optimization)

---

## Contributing
To contribute:
1. Fork the repository.
2. Create a new branch for your feature or fix.
3. Submit a pull request.

---

## Contact
For questions or suggestions, feel free to reach out to us:
- **Project Team:**
   - Klein Cafa kleinlester.cafa@ontariotechu.net
   - Tomasz Puzio tomasz.puzio@ontariotechu.net
   - DJ Leamen dj.leamen@ontariotechu.net
   - Juliana Losada Prieto juliana.losadaprieto@ontariotechu.net

---

## Links

[GitHub (Desktop)](https://github.com/djleamen/SUSTAIN)

[GitHub (Web)](https://github.com/Tomasz0720/SUSTAINWebApp)

[GitHub iOS](https://github.com/cafakleinn/SUSTAINForiOS)

[GitHub Android](https://github.com/Tomasz0720/SUSTAINForAndroid)


Let’s build a more sustainable AI future together!
