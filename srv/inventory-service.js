const cds = require('@sap/cds');

module.exports = async function () {

  const { Products, Suppliers, StockMovements  } = this.entities;

  // Connect to external service
  const northwind = await cds.connect.to('NorthwindSuppliersData');

  /**
   * Action: fetchSupplier
   */
  this.on('fetchSupplier', async (req) => {

    const { productID, supplierID } = req.data;
    const tx = cds.tx(req);

    // 1️⃣ Validate input
    if (!productID) {
      return req.error(400, 'productID is required');
    }

    // 2️⃣ Validate product exists
    const product = await tx.run(
      SELECT.one.from(Products).where({ ID: productID })
    );

    if (!product) {
      return req.error(404, 'Product not found');
    }

    // 3️⃣ Call external Northwind service
    let extSupplier;

    try {
      extSupplier = await northwind.run(
        SELECT.one.from('Suppliers').where({ SupplierID: supplierID })
      );
    } catch (e) {
      return req.error(502, 'Failed to fetch supplier from Northwind');
    }

    if (!extSupplier) {
      return req.error(404, 'Supplier not found in Northwind');
    }

    // 4️⃣ Validate required fields
    const requiredFields = [
      'CompanyName',
      'ContactName',
      'City',
      'Country',
      'Phone'
    ];

    for (const field of requiredFields) {
      if (!extSupplier[field]) {
        return req.error(400, `Missing supplier field: ${field}`);
      }
    }

    // 5️⃣ Check if supplier already exists locally
    let localSupplier = await tx.run(
      SELECT.one.from(Suppliers).where({
        name: extSupplier.CompanyName
      })
    );

    // 6️⃣ Insert supplier if not exists
    if (!localSupplier) {
      await tx.run(
        INSERT.into(Suppliers).entries({
          name: extSupplier.CompanyName,
          contactName: extSupplier.ContactName,
          city: extSupplier.City,
          country: extSupplier.Country,
          phone: extSupplier.Phone
        })
      );

      localSupplier = await tx.run(
        SELECT.one.from(Suppliers).where({
          name: extSupplier.CompanyName
        })
      );
    }

    // 7️⃣ Link product ↔ supplier
    await tx.run(
      UPDATE(Products)
        .set({ supplier_ID: localSupplier.ID })
        .where({ ID: productID })
    );

    // 8️⃣ RETURN (OData V4 compliant)
    return {
      value: `Supplier '${extSupplier.CompanyName}' linked to product successfully`
    };
  });

  /**
   * Action: addStock
   */
  this.on('addStock', async (req) => {

    const { productID, quantity } = req.data;
    const tx = cds.tx(req);

    // 1️⃣ Validation
    if (!productID) {
      return req.error(400, 'productID is required');
    }

    if (!quantity || quantity <= 0) {
      return req.error(400, 'quantity must be greater than 0');
    }

    // 2️⃣ Fetch product
    const product = await tx.run(
      SELECT.one.from(Products).where({ ID: productID })
    );

    if (!product) {
      return req.error(404, 'Product not found');
    }

    const updatedStock = product.stock + quantity;

    // 3️⃣ Update stock
    await tx.run(
      UPDATE(Products)
        .set({ stock: updatedStock })
        .where({ ID: productID })
    );

    // 4️⃣ Insert stock movement
    await tx.run(
      INSERT.into(StockMovements).entries({
        product_ID: productID,
        movementType: 'IN',
        quantity: quantity,
        movementAt: new Date()
      })
    );

    // 5️⃣ Return updated stock (OData V4 compliant)
    return { value: updatedStock };
  });

  /**
   * Action: removeStock
   */
  this.on('removeStock', async (req) => {

    const { productID, quantity } = req.data;
    const tx = cds.tx(req);

    // 1️⃣ Validation
    if (!productID) {
      return req.error(400, 'productID is required');
    }

    if (!quantity || quantity <= 0) {
      return req.error(400, 'quantity must be greater than 0');
    }

    // 2️⃣ Fetch product
    const product = await tx.run(
      SELECT.one.from(Products).where({ ID: productID })
    );

    if (!product) {
      return req.error(404, 'Product not found');
    }

    // 3️⃣ Stock must not go negative
    if (product.stock < quantity) {
      return req.error(400, 'Insufficient stock');
    }

    const updatedStock = product.stock - quantity;

    // 4️⃣ Update stock
    await tx.run(
      UPDATE(Products)
        .set({ stock: updatedStock })
        .where({ ID: productID })
    );

    // 5️⃣ Insert stock movement
    await tx.run(
      INSERT.into(StockMovements).entries({
        product_ID: productID,
        movementType: 'OUT',
        quantity: quantity,
        movementAt: new Date()
      })
    );

    // 6️⃣ Return updated stock
    return { value: updatedStock };
  });

};
