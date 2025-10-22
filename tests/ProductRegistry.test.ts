import { describe, it, expect, beforeEach } from "vitest";
import { stringUtf8CV, uintCV, bufferCV, noneCV, someCV, booleanCV } from "@stacks/transactions";

const ERR_NOT_AUTHORIZED = 100;
const ERR_INVALID_FARM_ID = 101;
const ERR_INVALID_PRODUCT_HASH = 102;
const ERR_INVALID_NAME = 103;
const ERR_INVALID_DESCRIPTION = 104;
const ERR_PRODUCT_EXISTS = 105;
const ERR_PRODUCT_NOT_FOUND = 106;

interface Product {
  farmId: number;
  productHash: Buffer;
  name: string;
  description: string;
  createdAt: number;
  creator: string;
  status: boolean;
  certifier: string | null;
  metadata: string;
}

interface Result<T> {
  ok: boolean;
  value: T;
}

class ProductRegistryMock {
  state: {
    productCounter: number;
    authorityContract: string | null;
    products: Map<number, Product>;
    productByHash: Map<string, { productId: number }>;
  } = {
    productCounter: 0,
    authorityContract: null,
    products: new Map(),
    productByHash: new Map(),
  };
  blockHeight: number = 0;
  caller: string = "ST1TEST";
  authorities: Set<string> = new Set(["ST1TEST"]);

  reset() {
    this.state = {
      productCounter: 0,
      authorityContract: null,
      products: new Map(),
      productByHash: new Map(),
    };
    this.blockHeight = 0;
    this.caller = "ST1TEST";
    this.authorities = new Set(["ST1TEST"]);
  }

  setAuthorityContract(contractPrincipal: string): Result<boolean> {
    if (contractPrincipal === "SP000000000000000000002Q6VF78") return { ok: false, value: false };
    if (this.state.authorityContract !== null) return { ok: false, value: false };
    this.state.authorityContract = contractPrincipal;
    return { ok: true, value: true };
  }

  registerProduct(farmId: number, productHash: Buffer, name: string, description: string, metadata: string): Result<number> {
    if (!this.state.authorityContract) return { ok: false, value: ERR_NOT_AUTHORIZED };
    if (farmId <= 0) return { ok: false, value: ERR_INVALID_FARM_ID };
    if (productHash.length === 0) return { ok: false, value: ERR_INVALID_PRODUCT_HASH };
    if (name.length === 0 || name.length > 50) return { ok: false, value: ERR_INVALID_NAME };
    if (description.length > 200) return { ok: false, value: ERR_INVALID_DESCRIPTION };
    if (metadata.length > 500) return { ok: false, value: ERR_INVALID_METADATA };
    const hashKey = productHash.toString("hex");
    if (this.state.productByHash.has(hashKey)) return { ok: false, value: ERR_PRODUCT_EXISTS };
    const id = this.state.productCounter + 1;
    this.state.products.set(id, { farmId, productHash, name, description, createdAt: this.blockHeight, creator: this.caller, status: true, certifier: null, metadata });
    this.state.productByHash.set(hashKey, { productId: id });
    this.state.productCounter = id;
    return { ok: true, value: id };
  }

  updateProduct(id: number, name: string, description: string, metadata: string): Result<boolean> {
    const product = this.state.products.get(id);
    if (!product) return { ok: false, value: ERR_PRODUCT_NOT_FOUND };
    if (product.creator !== this.caller) return { ok: false, value: ERR_NOT_AUTHORIZED };
    if (name.length === 0 || name.length > 50) return { ok: false, value: ERR_INVALID_NAME };
    if (description.length > 200) return { ok: false, value: ERR_INVALID_DESCRIPTION };
    if (metadata.length > 500) return { ok: false, value: ERR_INVALID_METADATA };
    this.state.products.set(id, { ...product, name, description, metadata });
    return { ok: true, value: true };
  }

  certifyProduct(id: number, certifier: string): Result<boolean> {
    const product = this.state.products.get(id);
    if (!product) return { ok: false, value: ERR_PRODUCT_NOT_FOUND };
    if (!this.state.authorityContract) return { ok: false, value: ERR_NOT_AUTHORIZED };
    if (certifier === "SP000000000000000000002Q6VF78") return { ok: false, value: ERR_NOT_AUTHORIZED };
    this.state.products.set(id, { ...product, certifier });
    return { ok: true, value: true };
  }

  deactivateProduct(id: number): Result<boolean> {
    const product = this.state.products.get(id);
    if (!product) return { ok: false, value: ERR_PRODUCT_NOT_FOUND };
    if (product.creator !== this.caller) return { ok: false, value: ERR_NOT_AUTHORIZED };
    this.state.products.set(id, { ...product, status: false });
    return { ok: true, value: true };
  }

  getProduct(id: number): Product | null {
    return this.state.products.get(id) || null;
  }

  getProductByHash(productHash: Buffer): Product | null {
    const hashKey = productHash.toString("hex");
    const entry = this.state.productByHash.get(hashKey);
    return entry ? this.state.products.get(entry.productId) || null : null;
  }

  getProductCount(): Result<number> {
    return { ok: true, value: this.state.productCounter };
  }

  isProductRegistered(productHash: Buffer): Result<boolean> {
    return { ok: true, value: this.state.productByHash.has(productHash.toString("hex")) };
  }
}

describe("ProductRegistry", () => {
  let contract: ProductRegistryMock;

  beforeEach(() => {
    contract = new ProductRegistryMock();
    contract.reset();
  });

  it("registers a product successfully", () => {
    contract.setAuthorityContract("ST2TEST");
    const hash = Buffer.from("a".repeat(32));
    const result = contract.registerProduct(1, hash, "Tomato", "Organic tomatoes", "Batch 2025");
    expect(result.ok).toBe(true);
    expect(result.value).toBe(1);
    const product = contract.getProduct(1);
    expect(product).toEqual({
      farmId: 1,
      productHash: hash,
      name: "Tomato",
      description: "Organic tomatoes",
      createdAt: 0,
      creator: "ST1TEST",
      status: true,
      certifier: null,
      metadata: "Batch 2025",
    });
  });

  it("rejects duplicate product hash", () => {
    contract.setAuthorityContract("ST2TEST");
    const hash = Buffer.from("a".repeat(32));
    contract.registerProduct(1, hash, "Tomato", "Organic tomatoes", "Batch 2025");
    const result = contract.registerProduct(2, hash, "Potato", "Organic potatoes", "Batch 2025B");
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_PRODUCT_EXISTS);
  });

  it("rejects unauthorized caller for update", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.registerProduct(1, Buffer.from("a".repeat(32)), "Tomato", "Organic tomatoes", "Batch 2025");
    contract.caller = "ST3FAKE";
    const result = contract.updateProduct(1, "NewTomato", "New description", "New metadata");
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_NOT_AUTHORIZED);
  });

  it("updates product successfully", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.registerProduct(1, Buffer.from("a".repeat(32)), "Tomato", "Organic tomatoes", "Batch 2025");
    const result = contract.updateProduct(1, "NewTomato", "New description", "New metadata");
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
    const product = contract.getProduct(1);
    expect(product?.name).toBe("NewTomato");
    expect(product?.description).toBe("New description");
    expect(product?.metadata).toBe("New metadata");
  });

  it("certifies product successfully", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.registerProduct(1, Buffer.from("a".repeat(32)), "Tomato", "Organic tomatoes", "Batch 2025");
    const result = contract.certifyProduct(1, "ST4CERT");
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
    const product = contract.getProduct(1);
    expect(product?.certifier).toBe("ST4CERT");
  });

  it("deactivates product successfully", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.registerProduct(1, Buffer.from("a".repeat(32)), "Tomato", "Organic tomatoes", "Batch 2025");
    const result = contract.deactivateProduct(1);
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
    const product = contract.getProduct(1);
    expect(product?.status).toBe(false);
  });

  it("rejects invalid farm ID", () => {
    contract.setAuthorityContract("ST2TEST");
    const result = contract.registerProduct(0, Buffer.from("a".repeat(32)), "Tomato", "Organic tomatoes", "Batch 2025");
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_INVALID_FARM_ID);
  });

  it("checks product existence correctly", () => {
    contract.setAuthorityContract("ST2TEST");
    const hash = Buffer.from("a".repeat(32));
    contract.registerProduct(1, hash, "Tomato", "Organic tomatoes", "Batch 2025");
    const result = contract.isProductRegistered(hash);
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
  });
});