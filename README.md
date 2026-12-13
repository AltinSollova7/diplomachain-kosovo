# DiplomaChain Kosovo

**Verifiable digital diplomas on the Compellio Registry API.**
BlockJump Open Innovation Challenges 2026 · Challenge 1 (Certifications) · Altin Sollova, University of Prishtina

▶ **Demo video (1:36):** [`demo/video/DiplomaChain-Kosovo-demo.mp4`](demo/video/DiplomaChain-Kosovo-demo.mp4). It was recorded against the real Compellio Registry API (DCAP.Web) and a local Anvil chain, and it is reproducible with `4-record-video.bat` / `node demo/record-demo.js`.

A university registrar issues a diploma. The diploma is registered as a **TAR (Tokenised Asset Record)** on the **Compellio Registry API**, and its SHA-256 checksum is anchored in a smart contract. The graduate gets a diploma with a QR code. An employer, embassy or foreign university scans the QR code and sees in seconds whether the diploma is **authentic, unchanged, issued by a recognised institution and not revoked**. They don't need to call the faculty, and no personal data goes on-chain.

```
Issuer portal ──JSON──▶ Compellio Registry API ──anchor──▶ Blockchain (1 contract per TAR)
     │                     POST /api/v1/TAR (issue)              getChecksum(version)
     │                     PUT  /api/v1/TAR/{id} (revoke = v2)   owner()
     ▼                     GET  /api/v1/TAR/{id}, /version/...
Diploma + QR ──scan──▶ Verifier: recompute SHA-256(payload) ─ compare ─ Registry checksum
                                  read anchor directly from the chain ─ compare
                                  contract owner ∈ trusted issuer wallets
                                  credentialStatus = valid
```

## What it does

| Step | How it uses the Compellio Registry API |
|---|---|
| **TAR Profile** | On first use the app registers a *Kosovo diploma* TAR Profile (`POST /api/v1/TAR`). Every diploma points to it in its `@context`. |
| **Issue** | The registrar fills in the diploma. The app builds a credential and registers it: `POST /api/v1/TAR` → `201 { id, version, checksum, data }`. |
| **Register / anchor** | The Registry deploys a contract for the TAR and stores the checksum on-chain. The TAR id is `urn:tar:eip155.<chainId>:<contract>`. |
| **Verify** | `GET /api/v1/TAR/{id}` plus every earlier version (`GET /api/v1/TAR/version/{id}:{n}`). The app recomputes the checksum itself, then reads `getChecksum` and `owner()` **directly from the blockchain** over JSON-RPC. It doesn't take the Registry's word for it. |
| **Revoke** | `PUT /api/v1/TAR/{id}` with `credentialStatus.state = "revoked"` creates version 2. Version 1 stays readable, which gives an auditable history. |

### Privacy by design (GDPR)
- The registry holds **no name and no personal number**, only the holder's initials and `holderHash = SHA-256(salt | normalised full name)`.
- The salt is printed only on the diploma, in the QR link fragment `#s=…`. A fragment is never sent to any server.
- The verifier can type the name printed on the paper diploma. The browser hashes it and compares the result.
- The signed diploma PDF can be fingerprinted (`evidence.documentSha256`). Hashing happens **in the browser**, so the PDF is never uploaded. A verifier can drop in the PDF they received and find out whether someone altered it.

### Verification checks
1. The record exists on the Compellio Registry.
2. The data is unchanged: the app recomputes SHA-256 of the registered payload itself (the exact JSON the Registry stores; SHA-256(JCS(payload)) per RFC 8785 is accepted too) and compares it with the Registry checksum.
3. The checksum is anchored on the blockchain, read directly from the TAR's contract.
4. The issuer is recognised: the contract `owner()` is a wallet in `trusted-issuers.json`. In production this list would be published by the accreditation authority.
5. The diploma has not been revoked: the latest version has `credentialStatus.state = "valid"`.

## Run it (≈5 minutes)

Requirements: **Docker Desktop** and **Node.js 18+**. On Windows, use Git Bash.

> **Windows without Docker/WSL?** Install the **.NET 8 SDK** and double-click **`2-start-no-docker.bat`**. It runs the same Compellio Registry API from its official source (github.com/compellio/DCAP.Web, `dotnet run`) plus a local Anvil chain, then starts the app. This is how the demo video was recorded.

```bash
# 1. Start the Compellio Registry API + local chain (+ explorer on :5100)
docker compose up -d
#    Registry API: http://localhost:8080   Swagger: http://localhost:8080/swagger   Chain: :8545

# 2. Start DiplomaChain
npm install
npm start            # http://localhost:3000

# 3. (optional) automated end-to-end test against the running stack
npm test
```

Open **http://localhost:3000/issuer**, issue a diploma, click **Diploma** to see the printable diploma with its QR code, and click **Verify**. Then click **Revoke** and verify again.

To scan the QR code with a phone on the same Wi-Fi network, start the app with your laptop's IP:
`PUBLIC_URL=http://192.168.1.23:3000 npm start`

### Configuration (environment variables)
| Variable | Default | Meaning |
|---|---|---|
| `REGISTRY_URL` | `http://localhost:8080` | Compellio Registry API |
| `CHAIN_RPC` | `http://localhost:8545` | JSON-RPC of the chain the Registry anchors on |
| `PUBLIC_URL` | `http://localhost:3000` | Base URL printed in QR codes |
| `ISSUER_NAME` | `Demo University of Prishtina` | Issuer name in credentials |
| `PORT` | `3000` | App port |

### Live testnet (Etherlink Shadownet)
Copy `.env.example` to `.env`. Set the key of a **new wallet** funded from the Etherlink faucet, plus the RPC URL and chain id. Then run `docker compose up -d` again and start the app with `CHAIN_RPC=https://node.shadownet.etherlink.com`. Add your wallet address to `trusted-issuers.json`. Never commit `.env`.

### Without Docker (development only)
`npm run mock` starts a small **test double** of the Registry API and a chain RPC, written from the DCAP.Web source, so the UI can be developed offline. The demo and the evaluation use the real Compellio Registry above.

## Project structure
```
server.js              HTTP server: issuer API, verification logic, TAR Profile
lib/registry.js        Compellio Registry API client (POST/PUT/GET TAR, versions, raw)
lib/chain.js           Direct on-chain reads (getChecksum, totalVersions, owner) over JSON-RPC
lib/canonical.js       JCS (RFC 8785), SHA-256, holder hash
public/                Issuer portal, verifier page, printable diploma
trusted-issuers.json   Recognised issuer wallets
docker-compose.yml     Compellio Registry + Anvil chain + Otterscan explorer
test/e2e.js            Issue → verify → revoke → verify, end to end
mock/                  Offline test double (development only)
```

## Roadmap to adoption
1. **Pilot** with one faculty at the University of Prishtina, issuing the 2027 graduating class of one programme.
2. **Integrate** with the university's student information system through a CSV/API batch import of each graduation list.
3. **Trust list** published by the Kosovo Accreditation Agency (KAA) with each accredited institution's wallet.
4. **Interoperability**: export as W3C Verifiable Credentials and connect to the European Digital Credentials for Learning (EDC) for recognition in the EU.

License: MIT
