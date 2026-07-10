/** @odoo-module **/

import { _t } from "@web/core/l10n/translation";
import { registry } from "@web/core/registry";
import { useService } from "@web/core/utils/hooks";
import { Layout } from "@web/search/layout";
import {
    isBarcodeScannerSupported,
    scanBarcode,
} from "@web/webclient/barcode/barcode_scanner";
import { useSetupAction } from "@web/webclient/actions/action_hook";
import { Component, onMounted, onWillStart, useState } from "@odoo/owl";

export class PickingBarcodeScannerAction extends Component {
    static template = "stock_picking_camera_scanner.ScannerAction";
    static components = { Layout };

    setup() {
        this.orm = useService("orm");
        this.notification = useService("notification");
        this.actionService = useService("action");
        this.activePickingId = this.props.action.context?.active_id || null;
        this.autoStartScanner = Boolean(this.props.action.context?.auto_start_scanner);
        this.display = {
            controlPanel: {},
            searchPanel: false,
        };
        this.state = useState({
            barcodeInput: "",
            scanning: false,
            loading: false,
            supported: isBarcodeScannerSupported(),
            statusMessage: "",
            errorMessage: "",
            picking: null,
            lines: [],
            scannedBarcode: "",
            lastScannedLineId: false,
        });

        onWillStart(async () => {
            if (this.activePickingId) {
                await this.loadPicking(this.activePickingId);
            }
        });

        onMounted(() => {
            if (!this.state.supported) {
                this.state.statusMessage = _t(
                    "This browser does not support camera access. You can still enter the barcode manually."
                );
                return;
            }
            if (this.autoStartScanner) {
                this.startCamera();
            }
        });

        useSetupAction({
            getLocalState: () => ({
                barcodeInput: this.state.barcodeInput,
                picking: this.state.picking,
                lines: [...this.state.lines],
                scannedBarcode: this.state.scannedBarcode,
                lastScannedLineId: this.state.lastScannedLineId,
            }),
        });
    }

    async loadPicking(pickingId) {
        this.state.loading = true;
        this.state.errorMessage = "";
        this.state.statusMessage = _t("Loading delivery order information...");
        try {
            const payload = await this.orm.call(
                "stock.picking",
                "get_picking_scan_payload",
                [],
                { picking_id: pickingId }
            );
            if (!payload.found) {
                this.state.errorMessage = payload.message;
                this.state.statusMessage = "";
                return;
            }
            this.applyPayload(payload);
            this.state.statusMessage = payload.message || _t("Ready to scan product barcodes.");
        } catch (error) {
            this.state.errorMessage = error.message || _t("Could not load delivery order data.");
            this.state.statusMessage = "";
        } finally {
            this.state.loading = false;
        }
    }

    applyPayload(payload) {
        this.state.picking = payload.picking || null;
        this.state.lines = payload.lines || [];
        this.state.scannedBarcode = payload.scanned_barcode || "";
        this.state.lastScannedLineId = payload.matched_line_id || false;
    }

    async processBarcode(barcode) {
        const value = (barcode || "").trim();
        if (!value) {
            this.state.errorMessage = _t("Please scan or enter a product barcode.");
            return;
        }
        this.state.loading = true;
        this.state.errorMessage = "";
        try {
            const payload = await this.orm.call(
                "stock.picking",
                "scan_product_barcode",
                [],
                {
                    picking_id: this.activePickingId,
                    barcode_value: value,
                }
            );
            this.applyPayload(payload);
            this.state.barcodeInput = value;
            if (payload.success) {
                this.state.statusMessage = payload.message || _t("The scanned line has been updated.");
                this.notification.add(payload.message || `${_t("Scanned barcode")}: ${value}`, {
                    type: "success",
                });
            } else {
                this.state.statusMessage = "";
                this.state.errorMessage = payload.message || _t("Could not process the scanned barcode.");
                this.notification.add(this.state.errorMessage, {
                    type: "warning",
                });
            }
        } catch (error) {
            this.state.errorMessage = error.message || _t("Could not process the scanned barcode.");
            this.state.statusMessage = "";
        } finally {
            this.state.loading = false;
            this.state.scanning = false;
        }
    }

    async startCamera() {
        if (this.state.scanning) {
            return;
        }
        if (!this.state.supported) {
            this.state.errorMessage = _t("This browser does not support camera access.");
            return;
        }
        this.state.errorMessage = "";
        this.state.scanning = true;
        this.state.statusMessage = _t("Opening the camera to scan a product barcode...");
        try {
            const barcode = await scanBarcode(this.env, "environment");
            if (barcode) {
                await this.processBarcode(barcode);
            } else {
                this.state.statusMessage = _t("No barcode was detected from the camera.");
            }
        } catch (error) {
            this.state.errorMessage = error.message || _t("Could not access the camera on this device.");
            this.state.statusMessage = "";
        } finally {
            this.state.scanning = false;
        }
    }

    async onManualSearch() {
        await this.processBarcode(this.state.barcodeInput);
    }

    openPicking() {
        if (!this.state.picking?.id) {
            return;
        }
        this.actionService.doAction({
            type: "ir.actions.act_window",
            res_model: "stock.picking",
            res_id: this.state.picking.id,
            views: [[false, "form"]],
            target: "current",
        });
    }

    updateBarcodeInput(ev) {
        this.state.barcodeInput = ev.target.value;
    }

    onBarcodeKeydown(ev) {
        if (ev.key === "Enter") {
            ev.preventDefault();
            this.onManualSearch();
        }
    }
}

registry.category("actions").add(
    "stock_picking_camera_scanner",
    PickingBarcodeScannerAction
);
