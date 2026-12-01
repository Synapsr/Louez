---
type: new
---

## Hide your store from search engines

A new switch in Online store → Search, "Hide store from search engines", asks search engines and AI assistants not to index your storefront: every page says noindex, robots.txt disallows the whole site, the sitemap is empty and llms.txt is no longer served. A hidden store also stays off the reeent marketplace, and is taken off it if it was listed; to publish it there again, let search engines index it first. Anyone with the link can still open the storefront and book. A store created through the API can start hidden with `allowSearchIndexing: false`, for a draft or a test store.
