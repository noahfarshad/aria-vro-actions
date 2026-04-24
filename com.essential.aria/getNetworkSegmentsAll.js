/**
 * vRO Action: getNetworkSegmentsAll
 * Module: com.essential.aria
 *
 * INPUT:  none
 * RETURN: Array/string
 *
 * Version: 2.0.0 - Tag-based filtering using servicenow:visible tag
 *                   Returns only networks tagged for ServiceNow dropdown.
 *                   To add a new segment to the dropdown, just add the
 *                   servicenow:visible tag to the fabric network in Aria.
 *                   No code changes needed.
 */

var vraHost = "", serviceUser = "", servicePassword = "";
var allConfigs = Server.findAllForType("ConfigurationElement");
for (var c = 0; c < allConfigs.length; c++) {
    if (allConfigs[c].name === "AriaCredentials") {
        var config = allConfigs[c];
        vraHost = config.getAttributeWithKey("vraHost").value;
        serviceUser = config.getAttributeWithKey("serviceUser").value;
        servicePassword = config.getAttributeWithKey("servicePassword").value;
        break;
    }
}
if (!vraHost || !serviceUser) { System.error("AriaCredentials not found"); return []; }
var apiVersion = "2021-07-15";

function getRestHost() {
    var hosts = Server.findAllForType("REST:RESTHost");
    for (var i = 0; i < hosts.length; i++) if (hosts[i].name === "Aria-IaaS") return hosts[i];
    System.error("REST Host 'Aria-IaaS' not found"); return null;
}
function restPost(rh, path, body) {
    var r = rh.createRequest("POST", path, body);
    r.setHeader("Content-Type","application/json"); r.setHeader("Accept","application/json");
    return r.execute();
}
function restGet(rh, token, path) {
    var r = rh.createRequest("GET", path);
    r.setHeader("Accept","application/json"); r.setHeader("Authorization","Bearer "+token);
    return r.execute();
}
function auth(rh) {
    var r1 = restPost(rh, "/csp/gateway/am/api/login?access_token",
        JSON.stringify({"username":serviceUser,"password":servicePassword}));
    if (r1.statusCode!==200) { System.error("Auth1: "+r1.statusCode); return null; }
    var rt = JSON.parse(r1.contentAsString).refresh_token;
    if (!rt) { System.error("No refresh_token"); return null; }
    var r2 = restPost(rh, "/iaas/api/login", JSON.stringify({"refreshToken":rt}));
    if (r2.statusCode!==200) { System.error("Auth2: "+r2.statusCode); return null; }
    return JSON.parse(r2.contentAsString).token;
}
function apiGetAll(rh, token, path) {
    var items=[], ps=200, skip=0, more=true;
    while(more) {
        var sep=path.indexOf("?")>=0?"&":"?";
        var resp=restGet(rh,token,path+sep+"apiVersion="+apiVersion+"&$top="+ps+"&$skip="+skip);
        if(resp.statusCode!==200){System.error("GET:"+resp.statusCode);break;}
        var b=JSON.parse(resp.contentAsString), c=b.content||[];
        for(var i=0;i<c.length;i++)items.push(c[i]);
        more=((b.totalElements||0)>skip+ps); skip+=ps;
    }
    return items;
}

try {
    System.log("getNetworkSegmentsAll v2.0: Tag-filtered segments (servicenow:visible)");
    var rh = getRestHost(); if(!rh) return [];
    var token = auth(rh); if(!token) return [];

    // Scan ALL fabric networks, only return those with servicenow:visible tag
    var seen = {}, result = [], scanned = 0;
    var ps2 = 200, skip2 = 0, more2 = true;

    while (more2) {
        var resp2 = restGet(rh, token, "/iaas/api/fabric-networks?apiVersion=" + apiVersion + "&$top=" + ps2 + "&$skip=" + skip2);
        if (resp2.statusCode !== 200) break;
        var b2 = JSON.parse(resp2.contentAsString), nets = b2.content || [];

        for (var n = 0; n < nets.length; n++) {
            var net = nets[n];
            if (!net.name || seen[net.name]) continue;

            // Check for servicenow:visible tag
            var netTags = net.tags || [];
            for (var t = 0; t < netTags.length; t++) {
                if (netTags[t].key === "servicenow" && netTags[t].value === "visible") {
                    seen[net.name] = true;
                    result.push(net.name);
                    break;
                }
            }
        }

        scanned += nets.length;
        more2 = ((b2.totalElements || 0) > skip2 + ps2);
        skip2 += ps2;
    }

    result.sort();

    System.log("========================================");
    System.log("RESULT: " + result.length + " segments (servicenow:visible)");
    System.log("Scanned: " + scanned + " total fabric networks");
    if (result.length > 0) {
        System.log("First 5: " + result.slice(0, 5).join(", "));
        System.log("Last 5: " + result.slice(-5).join(", "));
    }
    System.log("========================================");

    return result;

} catch (e) { System.error("FAILED: " + e.message); return []; }
