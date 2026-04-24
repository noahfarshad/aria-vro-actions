# Changelog

All notable changes to this project are documented here.

## [1.0.0] — 2026-04-23

### Added

- Initial public release. Reference implementation from a real-world enterprise VMware Aria Automation deployment.
- Three vRO JavaScript actions for dynamic VM provisioning: addDataDisksOnDeploy (compute.provision.post subscription for post-provision disk attach), getNetworkSegmentsAll (dynamic catalog-form dropdown populated from fabric network tags), getNetworkProfileTag (network profile routing helper).

### Notes

- All customer-specific identifiers have been replaced with generic example values.
- Configuration files use placeholder credentials (ChangeMe!) that must be replaced with your own before use.
- Hostnames follow the *.example.com pattern and IP addresses use the RFC 5737 documentation range (192.0.2.0/24).
