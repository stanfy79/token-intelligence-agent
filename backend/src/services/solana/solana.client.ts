import { Connection, PublicKey } from "@solana/web3.js";
import { env } from "../../config/env";
import { ApiError } from "../../utils/errors";

/** Validate a Solana token mint address. Returns an error string or null. */
export function validateTokenAddress(address: string): string | null {
  const trimmed = (address || "").trim();
  if (!trimmed) return "Paste a Solana token address first.";
  if (trimmed.length < 32 || trimmed.length > 44) return "That address does not look like a Solana token address (expected 32 to 44 characters).";
  try {
    new PublicKey(trimmed);
    return null;
  } catch {
    return "That address is not a valid Solana address. Check it and try again.";
  }
}

export interface MintCheck {
  exists: boolean;
  isMint: boolean;
  mintAuthorityLive: boolean | null;
  freezeAuthorityLive: boolean | null;
  supply: string | null;
  decimals: number | null;
}

/**
 * Second check on the mint account, read directly from Solana RPC.
 * The mint account layout: option(4) + mintAuthority(32) + supply(8) +
 * decimals(1) + isInitialized(1) + option(4) + freezeAuthority(32).
 */
export async function checkMint(address: string): Promise<MintCheck> {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const connection = new Connection(env.solanaRpcUrl, {
        commitment: "confirmed",
        fetch: (input, init) => fetch(input, { ...init, signal: AbortSignal.timeout(8_000) }),
      });
      const pubkey = new PublicKey(address);
      const info = await connection.getAccountInfo(pubkey);
      if (!info) return { exists: false, isMint: false, mintAuthorityLive: null, freezeAuthorityLive: null, supply: null, decimals: null };
      const data = Buffer.from(info.data);
      const tokenProgram = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
      const token2022 = "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb";
      const owner = info.owner.toBase58();
      const isMint = data.length >= 82 && (owner === tokenProgram || owner === token2022);
      if (!isMint) return { exists: true, isMint: false, mintAuthorityLive: null, freezeAuthorityLive: null, supply: null, decimals: null };
      const mintOption = data.readUInt32LE(0);
      const freezeOpt = data.readUInt32LE(46);
      return {
        exists: true,
        isMint: true,
        mintAuthorityLive: mintOption === 1 ? true : mintOption === 0 ? false : null,
        freezeAuthorityLive: freezeOpt === 1 ? true : freezeOpt === 0 ? false : null,
        supply: data.readBigUInt64LE(36).toString(),
        decimals: data[44],
      };
    } catch {
      if (attempt === 1) {
        throw new ApiError(502, "Could not check the mint on Solana. Check your connection and try again.");
      }
    }
  }
  throw new ApiError(502, "Could not check the mint on Solana. Check your connection and try again.");
}
