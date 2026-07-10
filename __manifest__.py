{
    "name": "Stock Picking Camera Scanner",
    "author": "OpenAI",
    "license": "LGPL-3",
    "version": "17.0.1.0.0",
    "depends": [
        "stock",
    ],
    "data": [
        "views/stock_picking_views.xml",
    ],
    "assets": {
        "web.assets_backend": [
            "stock_picking_camera_scanner/static/src/js/picking_barcode_scanner.js",
            "stock_picking_camera_scanner/static/src/xml/picking_barcode_scanner.xml",
            "stock_picking_camera_scanner/static/src/scss/picking_barcode_scanner.scss",
        ],
    },
    "installable": True,
    "application": False,
}
