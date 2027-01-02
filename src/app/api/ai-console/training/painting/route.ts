import { guardHistoryRequest, historyHeaders } from "@/server/ai-console/training-history-http"
import { imageRequest, paintingImage, readPainting } from "@/server/ai-console/native-painting.mjs"

import { jointSnapshot, jointImage, inheritedPainting } from "@/server/ai-console/native-joint-painting.mjs"

export const dynamic = "force-dynamic"

export async function GET(request: Request) {
  const rejected = guardHistoryRequest(request, ["pair", "kind", "sha", "candidate"])
  if (rejected) return rejected
  const url = new URL(request.url)
  const origin = request.headers.get("origin")
  if (request.headers.get("sec-fetch-site") === "cross-site" || (origin && origin !== url.origin)) {
    return new Response(null, { status: 403, headers: historyHeaders })
  }
  const params = url.searchParams
  if (params.has("candidate")) {
    if (params.get("candidate") === "v32") {
      try {
        if (params.size === 1) return Response.json(inheritedPainting(), { headers: historyHeaders })
        const query = Object.fromEntries(params)
        if (params.size !== 4 || !/^(?:0|[1-9]\d{0,3})$/.test(query.pair) || +query.pair % 24 || +query.pair > 1152
          || !(query.pair === "0" ? /^(parent|prediction|target|hd2|hd36|hd38)$/ : /^(heat|prediction|target|hd2|hd36|hd38)$/).test(query.kind)
          || !/^[a-f0-9]{64}$/.test(query.sha)) return new Response(null, { status: 400, headers: historyHeaders })
        return new Response(new Uint8Array(inheritedPainting(query) as Uint8Array), {
          headers: { ...historyHeaders, "Content-Type": "image/png", "Cross-Origin-Resource-Policy": "same-origin" },
        })
      } catch {
        return new Response(null, { status: params.size === 1 ? 503 : 404, headers: historyHeaders })
      }
    }
    if (params.get("candidate") !== "v31") return new Response(null, { status: 400, headers: historyHeaders })
    try {
      if (params.size === 1) return Response.json(jointSnapshot(), { headers: historyHeaders })
      const query = Object.fromEntries(params)
      if (!/^(?:[1-9]\d{0,3})$/.test(query.pair) || +query.pair % 24 || +query.pair > 1152 ||
          !/^(target|prediction|heat|hd2|hd36|hd38)$/.test(query.kind) || !/^[a-f0-9]{64}$/.test(query.sha)) {
        return new Response(null, { status: 400, headers: historyHeaders })
      }
      return new Response(new Uint8Array(jointImage(query) as Uint8Array), {
        headers: { ...historyHeaders, "Content-Type": "image/png", "Cross-Origin-Resource-Policy": "same-origin" },
      })
    } catch {
      return new Response(null, { status: params.size === 1 ? 503 : 404, headers: historyHeaders })
    }
  }
  if (!params.size) return Response.json(await readPainting(), { headers: historyHeaders })
  const query = Object.fromEntries(params)
  if (!imageRequest(query)) return new Response(null, { status: 400, headers: historyHeaders })
  try {
    const png = paintingImage(query)
    return new Response(new Uint8Array(png), {
      headers: { ...historyHeaders, "Content-Type": "image/png", "Cross-Origin-Resource-Policy": "same-origin" },
    })
  } catch {
    return new Response(null, { status: 404, headers: historyHeaders })
  }
}
