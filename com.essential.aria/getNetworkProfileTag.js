/**
 * vRO Action: getNetworkProfileTag
 * Module: com.essential.aria
 * Version: 2.0.0
 *
 * Returns the Aria network profile capability tag for the given segment.
 * Returns Array/string for use with $dynamicEnum in blueprint inputs.
 *
 * Routing logic:
 *   G-*  segments → network:global-stretched (NSX Global Stretched profile)
 *   All others    → network:tx-overlay (TX) or network:va-overlay (VA)
 *
 * Inputs:
 *   networkSegment (Array/string) - e.g. "G-CI-IDM-PROD-SEG01"
 *   location       (Array/string) - "TX-SDDC" or "VA-SDDC"
 *
 * Return type: Array/string (check Array box in vRO)
 */

if (!networkSegment || networkSegment === "") {
    System.log("getNetworkProfileTag: no segment provided, defaulting to tx-overlay");
    return ["network:tx-overlay"];
}

// G-* segments are stretched across both DCs via NSX Global Manager
if (networkSegment.indexOf("G-") === 0) {
    System.log("getNetworkProfileTag: G-* segment → network:global-stretched");
    return ["network:global-stretched"];
}

// All other segments route to the local NSX overlay profile
if (location === "VA-SDDC") {
    System.log("getNetworkProfileTag: VA overlay segment → network:va-overlay");
    return ["network:va-overlay"];
}

System.log("getNetworkProfileTag: TX overlay segment → network:tx-overlay");
return ["network:tx-overlay"];
