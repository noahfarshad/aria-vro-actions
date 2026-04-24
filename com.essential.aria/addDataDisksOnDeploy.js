/**
 * addDataDisksOnDeploy.js — v12 FINAL
 *
 * Module: com.essential.aria
 * Action: addDataDisksOnDeploy
 *
 * Disk data is encoded in the Backup tag after the pipe delimiter:
 *   "disabled|1:50,100,100,100"  → backup disabled, 1 disk at 50 GB
 *   "enabled|0:100,100,100,100"  → backup enabled, no disks
 *   "disabled|3:50,100,200,100"  → backup disabled, 3 disks at 50,100,200 GB
 *
 * The action splits on "|", takes the second part for disk config,
 * attaches the requested disks. No dedicated disk tag on the VM.
 *
 * Inputs (from workflow wrapper):
 *   inputProperties (Properties) — the full event payload from Aria
 *
 * Author: Noah Farshad (noah@essential.coach)
 * Last Updated: 2026-04-16
 */

// ============================================================================
// CONFIG
// ============================================================================

var DRY_RUN = false;
var LOG_PREFIX = "[addDataDisksOnDeploy]";

// ============================================================================
// MAIN
// ============================================================================

System.log(LOG_PREFIX + " === START === DRY_RUN=" + DRY_RUN);

try {
    var resourceNames = inputProperties.get("resourceNames");
    var tags = inputProperties.get("tags");

    if (!resourceNames || resourceNames.length === 0) {
        System.warn(LOG_PREFIX + " No resourceNames in payload — exiting.");
        System.log(LOG_PREFIX + " === END (no resources) ===");
    } else {
        var vmName = resourceNames[0];
        System.log(LOG_PREFIX + " VM name from payload: " + vmName);

        if (!tags) {
            System.warn(LOG_PREFIX + " No tags in event payload.");
            System.log(LOG_PREFIX + " === END (no tags) ===");
        } else {
            // 1. Extract disk data from the Backup tag
            var backupTag = tags.get("Backup") || "disabled|0:0,0,0,0";
            System.log(LOG_PREFIX + " Backup tag raw: " + backupTag);

            var pipeParts = backupTag.split("|");
            var diskData = (pipeParts.length > 1) ? pipeParts[1] : "0:0,0,0,0";

            var colonParts = diskData.split(":");
            var diskCount = parseInt(colonParts[0], 10) || 0;
            var diskSizes = [];

            if (colonParts.length > 1) {
                var sizeParts = colonParts[1].split(",");
                for (var s = 0; s < sizeParts.length; s++) {
                    var n = parseInt(sizeParts[s], 10);
                    diskSizes.push(isNaN(n) ? 0 : n);
                }
            }

            System.log(LOG_PREFIX + " diskCount = " + diskCount);
            System.log(LOG_PREFIX + " disk sizes (GB) = [" + diskSizes.join(", ") + "]");

            // 2. Skip cleanly if no disks requested
            if (diskCount === 0) {
                System.log(LOG_PREFIX + " No additional disks requested.");
                System.log(LOG_PREFIX + " === END (count=0) ===");
            } else {
                // 3. Resolve the vCenter VM
                var vcVm = findVm(vmName);
                if (!vcVm) {
                    throw "VM not found in vCenter: " + vmName;
                }
                System.log(LOG_PREFIX + " Resolved VM: " + vcVm.name);

                // 4. Resolve the datastore (same as OS disk)
                var targetDatastore = getVmPrimaryDatastore(vcVm);
                System.log(LOG_PREFIX + " Target datastore: " + targetDatastore.name);

                // 5. Attach each requested disk
                var attachedCount = 0;
                for (var i = 0; i < diskCount; i++) {
                    var diskNum = i + 1;
                    var sizeGB = (i < diskSizes.length) ? diskSizes[i] : 0;

                    if (sizeGB <= 0) {
                        System.warn(LOG_PREFIX + " Disk " + diskNum +
                                    " size is " + sizeGB + " GB — skipping.");
                        continue;
                    }

                    System.log(LOG_PREFIX + " --- Disk " + diskNum + " ---");

                    if (!DRY_RUN) {
                        attachDisk(vcVm, targetDatastore, sizeGB, diskNum);
                        attachedCount++;
                    } else {
                        System.log(LOG_PREFIX + " DRY_RUN — would attach " +
                                   sizeGB + " GB to " + vcVm.name);
                    }
                }

                System.log(LOG_PREFIX + " === END === attached " + attachedCount +
                           " of " + diskCount + " disk(s)");
            }
        }
    }
} catch (e) {
    System.error(LOG_PREFIX + " EXCEPTION: " + e);
    throw e;
}


// ============================================================================
// HELPERS
// ============================================================================

function findVm(vmName) {
    try {
        var allVms = Server.findAllForType("VC:VirtualMachine");
        if (allVms) {
            for (var k = 0; k < allVms.length; k++) {
                if (allVms[k].name === vmName) {
                    return allVms[k];
                }
            }
        }
    } catch (e) {
        System.warn(LOG_PREFIX + " VM lookup error: " + e);
    }
    return null;
}

function getVmPrimaryDatastore(vcVm) {
    var devices = vcVm.config.hardware.device;
    for (var d = 0; d < devices.length; d++) {
        var dev = devices[d];
        if (dev instanceof VcVirtualDisk) {
            var backing = dev.backing;
            if (backing && backing.datastore) {
                return backing.datastore;
            }
        }
    }
    var dsList = vcVm.datastore;
    if (dsList && dsList.length > 0) {
        return dsList[0];
    }
    throw "Could not determine target datastore for VM: " + vcVm.name;
}

function attachDisk(vcVm, datastore, sizeGB, diskNum) {
    System.log(LOG_PREFIX + " Attaching " + sizeGB + " GB disk " +
               diskNum + " to " + vcVm.name);

    var controllerKey = -1;
    var usedUnits = [];
    var devices = vcVm.config.hardware.device;
    for (var i = 0; i < devices.length; i++) {
        var dev = devices[i];
        if (dev instanceof VcVirtualLsiLogicSASController ||
            dev instanceof VcVirtualLsiLogicController ||
            dev instanceof VcParaVirtualSCSIController) {
            if (controllerKey === -1) {
                controllerKey = dev.key;
            }
        }
        if (dev instanceof VcVirtualDisk && dev.controllerKey === controllerKey) {
            usedUnits.push(dev.unitNumber);
        }
    }
    if (controllerKey === -1) {
        throw "No SCSI controller found on VM " + vcVm.name;
    }

    var nextUnit = 0;
    while (usedUnits.indexOf(nextUnit) !== -1 || nextUnit === 7) {
        nextUnit++;
    }

    System.log(LOG_PREFIX + " Controller key: " + controllerKey +
               ", unit: " + nextUnit + ", datastore: " + datastore.name);

    var diskBacking = new VcVirtualDiskFlatVer2BackingInfo();
    diskBacking.diskMode = "persistent";
    diskBacking.thinProvisioned = true;
    diskBacking.fileName = "[" + datastore.name + "]";
    diskBacking.datastore = datastore;

    var newDisk = new VcVirtualDisk();
    newDisk.key = -1;
    newDisk.controllerKey = controllerKey;
    newDisk.unitNumber = nextUnit;
    newDisk.capacityInKB = sizeGB * 1024 * 1024;
    newDisk.backing = diskBacking;

    var deviceSpec = new VcVirtualDeviceConfigSpec();
    deviceSpec.operation = VcVirtualDeviceConfigSpecOperation.add;
    deviceSpec.fileOperation = VcVirtualDeviceConfigSpecFileOperation.create;
    deviceSpec.device = newDisk;

    var configSpec = new VcVirtualMachineConfigSpec();
    configSpec.deviceChange = [deviceSpec];

    var task = vcVm.reconfigVM_Task(configSpec);
    System.getModule("com.vmware.library.vc.basic").vim3WaitTaskEnd(task, true, 2);
    System.log(LOG_PREFIX + " Disk " + diskNum + " (" + sizeGB + " GB) attached successfully.");
}
