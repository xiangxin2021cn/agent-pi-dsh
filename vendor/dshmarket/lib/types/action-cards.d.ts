/**
 * Native DSH Action Cards integration (`@deepseek-ai/dsh-action-cards`, 0.2.2+ / 0.2.3-alpha).
 *
 * Registers the `dsh_market_install_plugin` card kind when the host provides
 * `ctx.actionCards`, so the assistant can propose clickable community-plugin
 * install cards right below chat answers with persistent decision state and
 * automatic reconciliation against the profile's installed packages.
 *
 * Security invariants (SECURITY.md):
 * - Zero runtime `zod` dependency: uses a strict structural `safeParse` matching
 *   `dsh-action-cards`'s runtime contract.
 * - Never installs an arbitrary model-supplied specifier: `details.name` is
 *   matched strictly against the server's loaded catalog (`loadRegistry()`), and
 *   installation runs through the market's own `/dsh-market/install` pipeline
 *   (which enforces policy `allow`/`deny`, mutation locking, and compatibility gates).
 * - Requires `{ global: true, writes: true }` on the `install` verb so read-only
 *   sessions or non-owner peers cannot trigger installs.
 */
import type { Registry, RegistryPlugin } from './registry.ts';
export declare const MARKET_INSTALL_ACTION = "dsh_market_install_plugin";
export interface MarketInstallCardDetails {
    readonly name: string;
    readonly reason?: string;
}
export interface ActionCardProposalLike<Details = Record<string, unknown>> {
    readonly cardId: string;
    readonly turn: number;
    readonly action: string;
    readonly title: string;
    readonly brief: string;
    readonly details: Details;
}
export interface ActionCardDecisionLike {
    readonly cardId: string;
    readonly action: string;
    readonly phase: string;
    readonly data?: Readonly<Record<string, unknown>>;
}
export type ActionCardResultLike = {
    readonly status: 'accepted';
} | {
    readonly status: 'settled';
    readonly decision: ActionCardDecisionLike;
} | {
    readonly status: 'refused';
    readonly reason: string;
} | {
    readonly status: 'unconfirmed';
    readonly reason: string;
};
export interface ActionCardKindLike<Details> {
    readonly action: string;
    readonly details: {
        safeParse(input: unknown): {
            success: true;
            data: Details;
        } | {
            success: false;
        };
    };
    readonly verbs: Readonly<Record<string, {
        readonly global?: true;
        readonly writes?: true;
    }>>;
    readonly openPhases?: readonly string[];
    readonly statusGuidance?: string;
    readonly statusFields?: readonly string[];
    reconcile?(agent: unknown, proposal: ActionCardProposalLike<Details>): Promise<void>;
    act(agent: unknown, proposal: ActionCardProposalLike<Details>, verb: string, payload?: Readonly<Record<string, unknown>>): Promise<ActionCardResultLike>;
}
export interface ActionCardSkillCandidateLike {
    readonly name: string;
    readonly description: string;
    readonly invocation: {
        readonly modelInvocable: boolean;
        readonly userInvocable: boolean;
    };
    readonly provider: string;
    readonly source: string;
    readonly rank: number;
    readonly locator: unknown;
}
export interface ActionCardSkillDefinitionLike {
    readonly name: string;
    readonly description: string;
    readonly invocation: {
        readonly modelInvocable: boolean;
        readonly userInvocable: boolean;
    };
    readonly provider: string;
    readonly source: string;
    readonly content: string;
}
export interface ActionCardsServiceLike {
    register<Details>(kind: ActionCardKindLike<Details>): () => void;
    record(agent: unknown, decision: ActionCardDecisionLike): void;
    skillProvider?(candidate: ActionCardSkillCandidateLike, get: (listed?: ActionCardSkillCandidateLike) => Promise<ActionCardSkillDefinitionLike>): unknown;
}
export interface SkillsServiceLike {
    registerProvider?(factory: unknown): () => void;
}
export interface ActionCardInstallOutcome {
    ok: boolean;
    hot?: boolean;
    restartRequired?: boolean;
    error?: string;
}
export interface ActionCardBridge {
    readInstalled(): Record<string, string>;
    installByUrl(url: string): Promise<ActionCardInstallOutcome>;
}
export declare function setActionCardBridge(bridge: ActionCardBridge | null): void;
export declare function currentActionCardBridge(): ActionCardBridge | null;
/** Structural validator for `dsh_market_install_plugin` card details (no zod runtime dependency). */
export declare const marketInstallDetailsSchema: {
    safeParse(input: unknown): {
        success: true;
        data: MarketInstallCardDetails;
    } | {
        success: false;
    };
};
/** Find a catalog entry by exact npm package name or catalog plugin name. */
export declare function resolveCatalogPlugin(registry: Registry, requestedName: string): RegistryPlugin | undefined;
export declare const MARKET_ACTION_CARD_SKILL_CANDIDATE: ActionCardSkillCandidateLike;
/**
 * Register the `dsh_market_install_plugin` Action Card kind (and optional skill
 * provider) against the host's `actionCards` service. Returns a disposer.
 */
export declare function registerMarketActionCards(actionCards: ActionCardsServiceLike, deps: {
    loadRegistry: () => Promise<Registry>;
    bridge?: () => ActionCardBridge | null;
    skills?: SkillsServiceLike;
}): () => void;
/**
 * Register the optional Action Card skill provider once `skills` is available
 * (supports hosts where `skills` mounts after `actionCards` or reloads).
 */
export declare function registerMarketActionCardSkill(actionCards: ActionCardsServiceLike, skills: SkillsServiceLike): () => void;
