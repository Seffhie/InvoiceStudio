const $ = (id) => document.getElementById(id);

const money = (amount) =>
  new Intl.NumberFormat("en-PH", {
    style: "currency",
    currency: "PHP",
  }).format(amount);

const today = () => {
  const d = new Date();
  return [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, "0"),
    String(d.getDate()).padStart(2, "0"),
  ].join("-");
};

const number = (value) => Math.max(0, Number(value) || 0);

const round = (value) => Math.round(value * 100) / 100;

const settingsFields = [
  "business",
  "address",
  "contact",
  "payment",
  "background",
  "accent",
  "rowColor",
];

const invoiceFields = [
  "type",
  "invoiceNumber",
  "customer",
  "orderId",
  "date",
  "dueDate",
  "terms",
  "discount",
  "paid",
  "notes",
];

let logoData = "";
let logoImage = null;
let editingId = null;

function readStorage(key, fallback) {
  try {
    return JSON.parse(localStorage.getItem(key)) ?? fallback;
  } catch {
    return fallback;
  }
}

let invoices = readStorage("invoiceHistory", []);
let settings = readStorage("businessSettings", {});

function store(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    alert("Unable to save. Device storage may be full.");
    return false;
  }
}

// BUSINESS SETTINGS

function getSettings() {
  const data = {};

  settingsFields.forEach((id) => {
    data[id] = $(id).value;
  });

  data.logo = logoData;

  return data;
}

function saveSettings() {
  const data = getSettings();

  if (store("businessSettings", data)) {
    settings = data;
    alert("Business settings saved.");
  }
}

function loadLogo(source) {
  logoData = source || "";
  logoImage = null;

  if (!logoData) {
    render();
    return;
  }

  const img = new Image();

  img.onload = () => {
    logoImage = img;
    render();
  };

  img.src = logoData;
}

function applySettings(data) {
  settingsFields.forEach((id) => {
    if (data[id] !== undefined) {
      $(id).value = data[id];
    }
  });

  loadLogo(data.logo);
}

$("logo").addEventListener("change", (event) => {
  const file = event.target.files[0];

  if (!file) return;

  const reader = new FileReader();

  reader.onload = () => {
    const img = new Image();

    img.onload = () => {
      const scale = Math.min(1, 800 / Math.max(img.width, img.height));

      const canvas = document.createElement("canvas");

      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);

      canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);

      loadLogo(canvas.toDataURL("image/png"));
    };

    img.src = reader.result;
  };

  reader.readAsDataURL(file);
});

// ORDER ITEMS

function addItem(data = {}) {
  const item = document.createElement("div");

  item.className = "item";

  item.innerHTML = `
        <label>Description</label>
        <input class="description" placeholder="Product name">

        <div class="grid">
            <div>
                <label>Quantity</label>
                <input class="qty" type="number"
                       min="1" step="1">
            </div>

            <div>
                <label>Rate</label>
                <input class="rate" type="number"
                       min="0" step="0.01">
            </div>

            <div>
                <label>Discount</label>
                <input class="item-discount" type="number"
                       min="0" step="0.01">
            </div>
        </div>

        <button class="danger" type="button">
            Remove Item
        </button>
    `;

  item.querySelector(".description").value = data.description || "";

  item.querySelector(".qty").value = data.qty ?? 1;

  item.querySelector(".rate").value = data.rate ?? 0;

  item.querySelector(".item-discount").value = data.discount ?? 0;

  item.querySelector("button").onclick = () => {
    item.remove();
    render();
  };

  $("items").appendChild(item);

  render();
}

function getItems() {
  return [...document.querySelectorAll(".item")].map((item) => {
    const description = item.querySelector(".description").value;

    const qty = Math.max(
      1,
      Math.floor(number(item.querySelector(".qty").value)),
    );

    const rate = number(item.querySelector(".rate").value);

    const gross = round(qty * rate);

    const discount = Math.min(
      gross,
      number(item.querySelector(".item-discount").value),
    );

    return {
      description,
      qty,
      rate,
      discount,
      amount: round(gross - discount),
    };
  });
}

// AUTOMATIC COMPUTATION

function calculate() {
  const items = getItems();

  const subtotal = round(
    items.reduce((sum, item) => sum + item.qty * item.rate, 0),
  );

  const itemDiscount = round(
    items.reduce((sum, item) => sum + item.discount, 0),
  );

  const extraDiscount = Math.min(
    subtotal - itemDiscount,
    number($("discount").value),
  );

  const discount = round(itemDiscount + extraDiscount);

  const total = round(subtotal - discount);

  const paid = number($("paid").value);

  const balance = round(Math.max(0, total - paid));

  const status =
    total === 0
      ? "No Balance"
      : balance === 0
        ? "Paid"
        : paid > 0
          ? "Partially Paid"
          : "Unpaid";

  $("subtotal").textContent = money(subtotal);
  $("discountTotal").textContent = money(discount);
  $("total").textContent = money(total);
  $("balance").textContent = money(balance);
  $("status").textContent = status;

  return {
    items,
    subtotal,
    itemDiscount,
    extraDiscount,
    discount,
    total,
    paid,
    balance,
    status,
  };
}

// INVOICE NUMBERING

function nextInvoiceNumber() {
  const highest = invoices.reduce((max, invoice) => {
    const match = invoice.invoiceNumber.match(/(\d+)$/);
    return Math.max(max, match ? Number(match[1]) : 0);
  }, 0);

  const sequence = Math.max(
    highest + 1,
    Number(localStorage.getItem("invoiceSequence")) || 1,
  );

  return "INV-" + String(sequence).padStart(5, "0");
}

// CANVAS PNG GENERATOR

const canvas = $("invoiceCanvas");
const ctx = canvas.getContext("2d");

function wrapText(text, maxWidth) {
  const lines = [];

  String(text || "")
    .split("\n")
    .forEach((paragraph) => {
      let line = "";

      paragraph.split(/\s+/).forEach((word) => {
        const test = line ? line + " " + word : word;

        if (ctx.measureText(test).width > maxWidth && line) {
          lines.push(line);
          line = word;
        } else {
          line = test;
        }

        while (ctx.measureText(line).width > maxWidth) {
          let cut = 1;

          while (
            cut < line.length &&
            ctx.measureText(line.slice(0, cut + 1)).width <= maxWidth
          )
            cut++;

          lines.push(line.slice(0, cut));
          line = line.slice(cut);
        }
      });

      lines.push(line);
    });

  return lines;
}

function text(value, x, y, size = 26, options = {}) {
  ctx.font = `${options.bold ? "bold " : ""}${size}px Arial`;

  ctx.fillStyle = options.color || "#202020";
  ctx.textAlign = options.align || "left";
  ctx.textBaseline = "top";

  ctx.fillText(String(value), x, y);
}

function paragraph(value, x, y, width, size = 24) {
  ctx.font = `${size}px Arial`;

  const lines = wrapText(value, width);

  lines.forEach((line, index) => {
    text(line, x, y + index * (size + 10), size);
  });

  return y + lines.length * (size + 10);
}

function render() {
  const data = calculate();

  const width = 1200;
  const margin = 55;
  const right = width - margin;

  const accent = $("accent").value;
  const rowColor = $("rowColor").value;

  // Measure content before setting canvas height.

  ctx.font = "25px Arial";

  const rowHeights = data.items.map((item) =>
    Math.max(64, wrapText(item.description, 375).length * 34 + 24),
  );

  ctx.font = "24px Arial";

  const noteHeight = wrapText($("notes").value, 1090).length * 34;

  const paymentHeight = wrapText($("payment").value, 1090).length * 34;

  const addressHeight = wrapText($("address").value, 550).length * 34;

  const contactHeight = wrapText($("contact").value, 550).length * 34;

  const customerHeight = wrapText($("customer").value, 550).length * 34;

  const tableY = Math.max(
    520,
    260 + addressHeight + contactHeight + customerHeight + 80,
  );

  canvas.width = width;

  canvas.height = Math.max(
    1250,
    tableY +
      rowHeights.reduce((a, b) => a + b, 0) +
      noteHeight +
      paymentHeight +
      490,
  );

  ctx.fillStyle = $("background").value;
  ctx.fillRect(0, 0, width, canvas.height);

  // Business logo or brand name.

  if (logoImage) {
    const scale = Math.min(480 / logoImage.width, 140 / logoImage.height);

    ctx.drawImage(
      logoImage,
      margin,
      45,
      logoImage.width * scale,
      logoImage.height * scale,
    );
  } else {
    ctx.font = "bold 56px Georgia";
    ctx.fillStyle = "#202020";
    ctx.textAlign = "left";
    ctx.textBaseline = "top";

    ctx.fillText($("business").value || "Your Business", margin, 65, 600);
  }

  ctx.fillStyle = rowColor;
  ctx.fillRect(margin, 195, 490, 5);

  text($("type").value, right, 65, 30, {
    align: "right",
  });

  text($("invoiceNumber").value, right, 105, 24, {
    align: "right",
  });

  text("Balance Due", right, 175, 25, {
    align: "right",
  });

  text(money(data.balance), right, 212, 38, {
    bold: true,
    align: "right",
  });

  // Business information.

  text($("business").value, margin, 230, 27, {
    bold: true,
  });

  let leftY = paragraph($("address").value, margin, 270, 550);

  leftY = paragraph($("contact").value, margin, leftY + 5, 550);

  text("Bill To", margin, leftY + 30, 22);

  paragraph($("customer").value || "Customer Name", margin, leftY + 65, 550);

  // Invoice information.

  const details = [
    ["Invoice Date", $("date").value],
    ["Due Date", $("dueDate").value],
    ["Terms", $("terms").value],
    ["Order ID", $("orderId").value],
    ["Status", data.status],
  ];

  details.forEach((detail, i) => {
    text(detail[0] + ":", 650, 300 + i * 35, 23);

    ctx.font = "23px Arial";
    ctx.textAlign = "right";
    ctx.fillStyle = "#202020";

    ctx.fillText(detail[1] || "—", right, 300 + i * 35, 310);
  });

  // Table header.

  let y = tableY;

  ctx.fillStyle = accent;
  ctx.fillRect(margin, y, 1090, 58);

  const headers = [
    ["#", 70],
    ["Description", 120],
    ["Qty", 535],
    ["Rate", 650],
    ["Discount", 835],
    ["Amount", 1020],
  ];

  headers.forEach(([label, x]) => {
    text(label, x, y + 16, 24, {
      bold: true,
    });
  });

  y += 58;

  // Table rows.

  data.items.forEach((item, i) => {
    const height = rowHeights[i];

    ctx.fillStyle = rowColor;
    ctx.fillRect(margin, y, 1090, height);

    text(i + 1, 70, y + 18, 24);

    paragraph(item.description || "Item", 120, y + 15, 375, 25);

    text(item.qty, 555, y + 18, 24, {
      align: "center",
    });

    text(money(item.rate), 775, y + 18, 23, {
      align: "right",
    });

    text(money(item.discount), 960, y + 18, 23, {
      align: "right",
    });

    text(money(item.amount), 1125, y + 18, 23, {
      align: "right",
    });

    ctx.strokeStyle = "#ffffff";
    ctx.beginPath();
    ctx.moveTo(margin, y + height);
    ctx.lineTo(right, y + height);
    ctx.stroke();

    y += height;
  });

  // Totals.

  y += 25;

  const totals = [
    ["Subtotal", data.subtotal],
    ["Discount", data.discount],
    ["Total", data.total],
    ["Amount Paid", data.paid],
    ["Balance Due", data.balance],
  ];

  totals.forEach(([label, amount], i) => {
    if (i === 4) {
      ctx.fillStyle = accent;
      ctx.fillRect(610, y - 7, 535, 48);
    }

    text(label, 630, y, 26, {
      bold: i === 2 || i === 4,
    });

    text(money(amount), 1125, y, 26, {
      align: "right",
      bold: i === 2 || i === 4,
    });

    y += 48;
  });

  // Footer.

  y += 45;

  y = paragraph($("notes").value, margin, y, 1090, 24);

  y += 30;

  text("Payment Information", margin, y, 25, {
    bold: true,
  });

  paragraph($("payment").value, margin, y + 40, 1090, 24);
}

// DOWNLOAD AND SHARE

function downloadPNG() {
  render();

  canvas.toBlob((blob) => {
    if (!blob) return;

    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");

    link.href = url;
    link.download = $("invoiceNumber").value + ".png";

    document.body.appendChild(link);
    link.click();
    link.remove();

    setTimeout(() => URL.revokeObjectURL(url), 3000);
  }, "image/png");
}

async function sharePNG() {
  render();

  const blob = await new Promise((resolve) =>
    canvas.toBlob(resolve, "image/png"),
  );

  if (!blob) return;

  const file = new File([blob], $("invoiceNumber").value + ".png", {
    type: "image/png",
  });

  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({
        files: [file],
        title: $("invoiceNumber").value,
      });
    } catch (error) {
      if (error.name !== "AbortError") downloadPNG();
    }
  } else {
    downloadPNG();
  }
}

// INVOICE HISTORY

function saveInvoice() {
  if (!$("customer").value.trim()) {
    alert("Please enter the customer name.");
    return;
  }

  const calculated = calculate();

  if (
    !calculated.items.length ||
    calculated.items.some((item) => !item.description.trim())
  ) {
    alert("Please complete the order items.");
    return;
  }

  const data = {};

  invoiceFields.forEach((id) => {
    data[id] = $(id).value;
  });

  data.id = editingId || $("invoiceNumber").value;
  data.items = calculated.items;
  data.total = calculated.total;
  data.status = calculated.status;
  data.businessSettings = getSettings();

  const updated = invoices.filter((invoice) => invoice.id !== data.id);

  updated.unshift(data);

  if (!store("invoiceHistory", updated)) return;

  invoices = updated;

  if (!editingId) {
    const sequence = Number(data.invoiceNumber.split("-").pop());

    localStorage.setItem("invoiceSequence", String(sequence + 1));
  }

  editingId = data.id;

  showHistory();

  alert("Invoice saved successfully.");
}

function loadInvoice(id) {
  const invoice = invoices.find((item) => item.id === id);

  if (!invoice) return;

  editingId = id;

  invoiceFields.forEach((field) => {
    $(field).value = invoice[field] ?? "";
  });

  applySettings(invoice.businessSettings || settings);

  $("items").innerHTML = "";

  invoice.items.forEach(addItem);

  render();

  window.scrollTo({ top: 0, behavior: "smooth" });
}

function deleteInvoice(id) {
  if (!confirm("Delete this invoice?")) return;

  const updated = invoices.filter((item) => item.id !== id);

  if (!store("invoiceHistory", updated)) return;

  invoices = updated;

  if (editingId === id) newInvoice(false);

  showHistory();
}

function showHistory() {
  const history = $("history");

  history.innerHTML = "";

  if (!invoices.length) {
    history.textContent = "No saved invoices yet.";
    return;
  }

  invoices.forEach((invoice) => {
    const card = document.createElement("div");

    card.className = "history-item";

    const heading = document.createElement("strong");
    heading.textContent = invoice.invoiceNumber;

    const customer = document.createElement("p");
    customer.textContent = invoice.customer;

    const details = document.createElement("p");
    details.textContent = money(invoice.total) + " • " + invoice.status;

    const edit = document.createElement("button");
    edit.textContent = "View / Edit";
    edit.onclick = () => loadInvoice(invoice.id);

    const remove = document.createElement("button");
    remove.className = "danger";
    remove.textContent = "Delete";
    remove.onclick = () => deleteInvoice(invoice.id);

    card.append(heading, customer, details, edit, remove);

    history.appendChild(card);
  });
}

// NEW INVOICE

function newInvoice(ask = true) {
  if (ask && !confirm("Start a new invoice?")) return;

  editingId = null;

  applySettings(settings);

  $("invoiceNumber").value = nextInvoiceNumber();

  $("type").value = "INVOICE";
  $("customer").value = "";
  $("orderId").value = "";
  $("date").value = today();
  $("dueDate").value = today();
  $("terms").value = "Due on Receipt";
  $("discount").value = 0;
  $("paid").value = 0;

  $("notes").value =
    "Thank you for shopping with us! Please double-check your order details and invoice.";

  $("items").innerHTML = "";

  addItem();

  render();
}

// INITIALIZATION

document.addEventListener("input", render);

function updateConnection() {
  $("connection").textContent = navigator.onLine ? "Online" : "Offline Mode";
}

window.addEventListener("online", updateConnection);
window.addEventListener("offline", updateConnection);

newInvoice(false);
showHistory();
updateConnection();

if ("serviceWorker" in navigator) {
  navigator.serviceWorker
    .register("./sw.js")
    .then(() => console.log("Service worker registered"))
    .catch((error) => console.error(error));
}
