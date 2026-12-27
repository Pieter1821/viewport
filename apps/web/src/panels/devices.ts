/** Screen sizes to design for, in CSS pixels. */
export const DEVICES: readonly { group: string; sizes: readonly (readonly [name: string, width: number, height: number])[] }[] = [
  {
    group: "Phones",
    sizes: [
      ["iPhone 18 Pro", 402, 874],
      ["iPhone 18 Pro Max", 440, 956],
      ["iPhone 17", 402, 874],
      ["iPhone Air", 420, 912],
      ["iPhone 16", 393, 852],
      ["iPhone 16 Plus", 430, 932],
      ["iPhone Duo, closed", 466, 678],
      ["iPhone Duo, open", 951, 669],
      ["iPhone 14 Plus", 428, 926],
      ["Android phone", 412, 917],
    ],
  },
  {
    group: "Tablets",
    sizes: [
      ["iPad mini", 744, 1133],
      ["iPad Pro 11 inch", 834, 1194],
      ["iPad Pro 13 inch", 1032, 1376],
    ],
  },
  {
    group: "Computers",
    sizes: [
      ["Laptop", 1280, 832],
      ["Desktop", 1440, 1024],
      ["Large desktop", 1920, 1080],
    ],
  },
];
