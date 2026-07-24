// Generic proxy to agent.ai actions API.
// Frontend posts { action: "search_results" | "get_instagram_profile" | "get_recent_tweets" | ..., params: {...} }
// and this forwards to the matching agent.ai endpoint using the server-side API key.
export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).end()

  const { action, params } = req.body || {}
  if (!action) return res.status(400).json({ error: { message: 'Missing "action" in request body' } })

  try {
    const response = await fetch(`https://api-lr.agent.ai/v1/action/${action}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${process.env.AGENTAI_API_KEY}`,
      },
      body: JSON.stringify(params || {}),
    })
    const data = await response.json()
    res.status(response.status).json(data)
  } catch (err) {
    res.status(500).json({ error: { message: err.message } })
  }
}
