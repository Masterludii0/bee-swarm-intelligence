--[[
================================================================================
  BSS Player Snapshot v1  —  Bee Swarm Simulator -> Bee Swarm Intelligence
================================================================================
  À exécuter dans un exécuteur Roblox (client, en jeu) APRÈS avoir, idéalement :
    1. ouvert le menu Système (icône engrenage) pour que les stats détaillées
       soient générées (elles sont lues dans l'interface quand elle est ouverte) ;
    2. (optionnel) ouvert le Backpack (inventaire) pour capturer les objets ;
    3. attendu que la ruche soit chargée (pas en écran de chargement).

  Le script lit uniquement des données côté client déjà visibles par le joueur :
    - Workspace.Honeycombs[sa ruche].Cells  : abeilles, niveau, Gifted, mutation
      (couleur du numéro de niveau), Beequip, radioactivité ;
    - Player.CoreStats                       : Honey, Pollen, Capacity ;
    - les Accessoires du personnage          : stuff équipé (outil, sac, masque,
      gardes, ceinture, bottes) ;
    - PlayerGui.ScreenGui.Bonuses            : buffs actifs ;
    - PlayerGui.ScreenGui.Menus.Children.System : stats du menu Système (si ouvert) ;
    - PlayerGui.ScreenGui.BackpackGui        : objets (si ouvert) ;
    - les attributs (Attributes) du joueur / personnage / ruche s'il y en a.

  Sortie : un bloc texte prêt à coller dans le chat de Bee Swarm Intelligence,
  délimité par « === BSS PLAYER SNAPSHOT v1 === » et « === END BSS PLAYER SNAPSHOT === ».
  Le script copie le bloc dans le presse-papiers (setclipboard si disponible),
  l'affiche dans une fenêtre avec un bouton « Copier », l'écrit dans la console
  et, si l'exécuteur le permet, l'enregistre dans bss_player_snapshot.txt.

  Aucun exploit mémoire, aucun contournement d'anti-triche, aucune requête réseau :
  uniquement la lecture d'instances et d'attributs accessibles côté client.
================================================================================
]]

local Players = game:GetService("Players")
local Workspace = game:GetService("Workspace")

local player = Players.LocalPlayer
if not player then
	error("LocalPlayer introuvable : lance ce script en jeu (pas dans un plugin).")
end

-- Table des équipements du jeu (générée depuis les seeds BSS de l'application).
-- Sert uniquement à reconnaître les Accessoires portés par le personnage.
local EQUIPMENT = {
    { id = "scooper", name = "Scooper", kind = "tool" },
    { id = "rake", name = "Rake", kind = "tool" },
    { id = "clippers", name = "Clippers", kind = "tool" },
    { id = "magnet", name = "Magnet", kind = "tool" },
    { id = "vacuum", name = "Vacuum", kind = "tool" },
    { id = "super-scooper", name = "Super-Scooper", kind = "tool" },
    { id = "pulsar", name = "Pulsar", kind = "tool" },
    { id = "electro-magnet", name = "Electro-Magnet", kind = "tool" },
    { id = "scissors", name = "Scissors", kind = "tool" },
    { id = "honey-dipper", name = "Honey Dipper", kind = "tool" },
    { id = "bubble-wand", name = "Bubble Wand", kind = "tool" },
    { id = "scythe", name = "Scythe", kind = "tool" },
    { id = "sticker-seeker", name = "Sticker-Seeker", kind = "tool" },
    { id = "golden-rake", name = "Golden Rake", kind = "tool" },
    { id = "spark-staff", name = "Spark Staff", kind = "tool" },
    { id = "porcelain-dipper", name = "Porcelain Dipper", kind = "tool" },
    { id = "petal-wand", name = "Petal Wand", kind = "tool" },
    { id = "tide-popper", name = "Tide Popper", kind = "tool" },
    { id = "dark-scythe", name = "Dark Scythe", kind = "tool" },
    { id = "gummyballer", name = "Gummyballer", kind = "tool" },
    { id = "pouch", name = "Pouch", kind = "bag" },
    { id = "jar", name = "Jar", kind = "bag" },
    { id = "backpack", name = "Backpack", kind = "bag" },
    { id = "canister", name = "Canister", kind = "bag" },
    { id = "mega-jug", name = "Mega-Jug", kind = "bag" },
    { id = "compressor", name = "Compressor", kind = "bag" },
    { id = "elite-barrel", name = "Elite Barrel", kind = "bag" },
    { id = "port-o-hive", name = "Port-O-Hive", kind = "bag" },
    { id = "blue-port-o-hive", name = "Blue Port-O-Hive", kind = "bag" },
    { id = "red-port-o-hive", name = "Red Port-O-Hive", kind = "bag" },
    { id = "porcelain-port-o-hive", name = "Porcelain Port-O-Hive", kind = "bag" },
    { id = "coconut-canister", name = "Coconut Canister", kind = "bag" },
    { id = "helmet", name = "Helmet", kind = "mask" },
    { id = "propeller-hat", name = "Propeller Hat", kind = "mask" },
    { id = "beekeeper-s-mask", name = "Beekeeper's Mask", kind = "mask" },
    { id = "honey-mask", name = "Honey Mask", kind = "mask" },
    { id = "fire-mask", name = "Fire Mask", kind = "mask" },
    { id = "bubble-mask", name = "Bubble Mask", kind = "mask" },
    { id = "gummy-mask", name = "Gummy Mask", kind = "mask" },
    { id = "demon-mask", name = "Demon Mask", kind = "mask" },
    { id = "diamond-mask", name = "Diamond Mask", kind = "mask" },
    { id = "bubble-bee-man-mask", name = "Bubble Bee Man Mask", kind = "mask" },
    { id = "brave-guard", name = "Brave Guard", kind = "guard", side = "right" },
    { id = "hasty-guard", name = "Hasty Guard", kind = "guard", side = "right" },
    { id = "bomber-guard", name = "Bomber Guard", kind = "guard", side = "left" },
    { id = "looker-guard", name = "Looker Guard", kind = "guard", side = "left" },
    { id = "blue-guard", name = "Blue Guard", kind = "guard", side = "right" },
    { id = "elite-blue-guard", name = "Elite Blue Guard", kind = "guard", side = "right" },
    { id = "bucko-guard", name = "Bucko Guard", kind = "guard", side = "right" },
    { id = "red-guard", name = "Red Guard", kind = "guard", side = "left" },
    { id = "elite-red-guard", name = "Elite Red Guard", kind = "guard", side = "left" },
    { id = "riley-guard", name = "Riley Guard", kind = "guard", side = "left" },
    { id = "cobalt-guard", name = "Cobalt Guard", kind = "guard", side = "right" },
    { id = "crimson-guard", name = "Crimson Guard", kind = "guard", side = "left" },
    { id = "belt-pocket", name = "Belt Pocket", kind = "belt" },
    { id = "belt-bag", name = "Belt Bag", kind = "belt" },
    { id = "mondo-belt-bag", name = "Mondo Belt Bag", kind = "belt" },
    { id = "honeycomb-belt", name = "Honeycomb Belt", kind = "belt" },
    { id = "petal-belt", name = "Petal Belt", kind = "belt" },
    { id = "coconut-belt", name = "Coconut Belt", kind = "belt" },
    { id = "basic-boots", name = "Basic Boots", kind = "boots" },
    { id = "hiking-boots", name = "Hiking Boots", kind = "boots" },
    { id = "beekeeper-s-boots", name = "Beekeeper's Boots", kind = "boots" },
    { id = "coconut-clogs", name = "Coconut Clogs", kind = "boots" },
    { id = "gummy-boots", name = "Gummy Boots", kind = "boots" },
}

local SLOT_LABELS = {
	tool = "Outil", bag = "Sac", mask = "Masque / chapeau",
	leftGuard = "Epaule gauche", rightGuard = "Epaule droite",
	belt = "Ceinture", boots = "Bottes",
}

-- Couleurs du numéro de niveau d'une abeille mutée (BSSwiki Mutation, 28 déc. 2026).
-- Orange / rouge / vert clair regroupent chacun deux variantes (pourcentage et plateau).
local MUTATION_COLORS = {
	{ id = "convert", c = Color3.fromRGB(254, 202, 65) },   -- #feca41
	{ id = "attack", c = Color3.fromRGB(232, 58, 54) },     -- #e83a36
	{ id = "gather", c = Color3.fromRGB(206, 255, 128) },   -- #ceff80
	{ id = "energy", c = Color3.fromRGB(172, 140, 88) },    -- #ac8c58
	{ id = "instant", c = Color3.fromRGB(243, 254, 30) },   -- #f3fe1e
	{ id = "movespeed", c = Color3.fromRGB(79, 184, 240) }, -- #4fb8f0
	{ id = "critical", c = Color3.fromRGB(71, 207, 114) },  -- #47cf72
	{ id = "ability", c = Color3.fromRGB(184, 165, 237) },  -- #b8a5ed
}

local MUTATION_WORDS = {
	{ "instant", "instant" }, { "movespeed", "movespeed" }, { "move", "movespeed" },
	{ "critical", "critical" }, { "ability", "ability" }, { "energy", "energy" },
	{ "convert", "convert" }, { "attack", "attack" }, { "gather", "gather" },
}

-- ----------------------------------------------------------------------------
-- Utilitaires
-- ----------------------------------------------------------------------------
local function safe(fn, ...)
	local ok, a, b = pcall(fn, ...)
	if ok then return a, b end
	return nil
end

local function trim(s)
	s = tostring(s or "")
	return (s:gsub("^%s+", ""):gsub("%s+$", ""))
end

local function oneLine(s)
	return (tostring(s or ""):gsub("[\r\n\t]+", " "):gsub("%s+", " "):gsub("^%s+", ""):gsub("%s+$", ""))
end

local function token(s)
	return (oneLine(s):gsub("%s+", "_"))
end

-- Minuscule + suppression des accents francais courants + alphanumerique seulement.
-- Les motifs n'utilisent que des octets echappes (source 100 % ASCII) : ils fonctionnent
-- que l'executeur lise le fichier en UTF-8 ou en Latin-1, et couvrent les deux encodages.
local function norm(s)
	s = tostring(s or ""):lower()
	-- UTF-8 (2 octets) puis Latin-1 (1 octet) : a, e, i, o, u, c.
	s = s:gsub("\195[\160\161\162\164]", "a"):gsub("[\224\225\226\228]", "a")
	s = s:gsub("\195[\169\168\170\171]", "e"):gsub("[\233\232\234\235]", "e")
	s = s:gsub("\195[\173\172\174\175]", "i"):gsub("[\237\236\238\239]", "i")
	s = s:gsub("\195[\179\178\180\182]", "o"):gsub("[\243\242\244\246]", "o")
	s = s:gsub("\195[\186\185\187\188]", "u"):gsub("[\250\249\251\252]", "u")
	s = s:gsub("\195\167", "c"):gsub("\231", "c")
	return (s:gsub("[^a-z0-9]", ""))
end

local function getValue(inst, childName)
	if not inst then return nil end
	local ch = inst:FindFirstChild(childName)
	if not ch then return nil end
	local v = safe(function() return ch.Value end)
	return v
end

local function round(n, d)
	local m = 10 ^ (d or 2)
	return math.floor(n * m + 0.5) / m
end

local function fmtNum(n)
	if type(n) ~= "number" then return tostring(n) end
	if n ~= n or n == math.huge or n == -math.huge then return "nan" end
	if math.abs(n - math.floor(n + 0.5)) < 1e-6 then
		return string.format("%.0f", n)
	end
	return tostring(round(n, 4))
end

local function findPath(root, parts)
	local cur = root
	for _, name in ipairs(parts) do
		if not cur then return nil end
		cur = cur:FindFirstChild(name)
	end
	return cur
end

local function readAttributes(inst)
	local ok, attrs = pcall(function() return inst:GetAttributes() end)
	if ok and type(attrs) == "table" then return attrs end
	return {}
end

local function collectTexts(inst, limit)
	local out = {}
	if not inst then return out end
	local ok, desc = pcall(function() return inst:GetDescendants() end)
	if not ok then return out end
	for _, d in ipairs(desc) do
		if #out >= limit then break end
		local cls = d.ClassName
		if cls == "TextLabel" or cls == "TextButton" then
			local t = oneLine(d.Text)
			if t ~= "" and t ~= "TextLabel" and t ~= "TextButton" then
				out[#out + 1] = t
			end
		elseif cls == "TextBox" then
			local t = oneLine(d.Text)
			if t ~= "" then out[#out + 1] = t end
		end
	end
	return out
end

-- ----------------------------------------------------------------------------
-- Équipement équipé (Accessoires du personnage)
-- ----------------------------------------------------------------------------
local equipByNorm = {}
for _, item in ipairs(EQUIPMENT) do
	local key = norm(item.name)
	equipByNorm[key] = item
	if item.kind == "boots" then
		equipByNorm[key .. "s"] = item
	end
	if key:sub(-1) == "s" then
		equipByNorm[key:sub(1, -2)] = equipByNorm[key:sub(1, -2)] or item
	end
end

local function matchEquipment(rawName)
	local n = norm(rawName)
	if n == "" then return nil, nil end
	local side = nil
	if n:sub(1, 4) == "left" then
		side = "left"
		n = n:sub(5)
	elseif n:sub(1, 5) == "right" then
		side = "right"
		n = n:sub(6)
	end
	local item = equipByNorm[n] or equipByNorm[n .. "s"] or equipByNorm[(n:gsub("s$", ""))]
	return item, side
end

local function slotForEquipment(item, side)
	if not item then return nil end
	if item.kind == "guard" then
		if item.side == "left" or side == "left" then return "leftGuard" end
		if item.side == "right" or side == "right" then return "rightGuard" end
		if item.id:find("crimson", 1, true) then return "leftGuard" end
		if item.id:find("cobalt", 1, true) then return "rightGuard" end
		return "leftGuard"
	end
	if item.kind == "tool" then return "tool" end
	if item.kind == "bag" then return "bag" end
	if item.kind == "mask" then return "mask" end
	if item.kind == "belt" then return "belt" end
	if item.kind == "boots" then return "boots" end
	return nil
end

local function extractStuff(character)
	local out, unmatched = {}, {}
	if not character then return out, unmatched end
	local seen = {}
	for _, child in ipairs(character:GetChildren()) do
		local item, side = matchEquipment(child.Name)
		if item then
			local slot = slotForEquipment(item, side)
			if slot and not out[slot] then out[slot] = item.id end
			seen[child] = true
		end
	end
	-- Repli : Accessoires imbriqués (certains accessoires sont parents d'autres objets).
	local ok, desc = pcall(function() return character:GetDescendants() end)
	if ok then
		for _, d in ipairs(desc) do
			local cls = d.ClassName
			if not seen[d] and (cls == "Accessory" or cls == "Tool") then
				local item, side = matchEquipment(d.Name)
				if item then
					local slot = slotForEquipment(item, side)
					if slot and not out[slot] then out[slot] = item.id end
				end
			end
		end
	end
	return out, unmatched
end

-- ----------------------------------------------------------------------------
-- Ruche
-- ----------------------------------------------------------------------------
local function findHive()
	local hc = Workspace:FindFirstChild("Honeycombs")
	if not hc then return nil, "Workspace.Honeycombs introuvable" end

	-- player.Honeycomb est un ObjectValue qui pointe en général directement sur le Model de la ruche.
	local hcValue = getValue(player, "Honeycomb")
	if typeof(hcValue) == "Instance" then
		if hcValue:IsA("Model") or hcValue.Parent == hc then
			return hcValue, nil
		end
	end
	if hcValue ~= nil then
		local raw = tostring(hcValue)
		local h = hc:FindFirstChild(raw) or hc:FindFirstChild("Hive" .. raw)
		if h then return h, nil end
		if tonumber(raw) then
			h = hc:FindFirstChild("Hive" .. tostring(math.floor(tonumber(raw))))
			if h then return h, nil end
		end
	end

	for _, h in ipairs(hc:GetChildren()) do
		local owner = h:FindFirstChild("Owner")
		local ov = owner and safe(function() return owner.Value end)
		if ov == player then return h, nil end
	end

	local idAttr = player:GetAttribute("HiveID") or player:GetAttribute("HiveId")
	if idAttr ~= nil then
		local h = hc:FindFirstChild("Hive" .. tostring(idAttr)) or hc:FindFirstChild(tostring(idAttr))
		if h then return h, nil end
	end

	return nil, "Aucune Honeycomb appartenant a " .. player.Name .. " (ruche non chargee ou pas encore reclamee)"
end

local function nearestMutation(color)
	if not color then return nil end
	local r, g, b = color.R, color.G, color.B
	-- Le niveau non muté est blanc/gris clair.
	if r > 0.80 and g > 0.80 and b > 0.80 then return nil end
	local best, bestD = nil, 1e9
	for _, m in ipairs(MUTATION_COLORS) do
		local d = math.abs(r - m.c.R) + math.abs(g - m.c.G) + math.abs(b - m.c.B)
		if d < bestD then bestD, best = d, m.id end
	end
	if bestD <= 0.24 then return best end
	return nil
end

local function mutationFromWord(text)
	local n = norm(text)
	if n == "" or n == "none" or n == "nil" then return nil end
	for _, pair in ipairs(MUTATION_WORDS) do
		if n:find(pair[1], 1, true) then
			local suffix = nil
			if n:find("percent", 1, true) or n:find("pct", 1, true) or n:find("pourcent", 1, true) then suffix = "percent" end
			if n:find("flat", 1, true) then suffix = "flat" end
			if pair[2] == "attack" or pair[2] == "gather" or pair[2] == "convert" then
				return suffix and (pair[2] .. "-" .. suffix) or pair[2]
			end
			return pair[2]
		end
	end
	return nil
end

local function familyOf(mutId)
	if not mutId then return nil end
	for _, base in ipairs({ "convert", "attack", "gather", "energy", "instant", "movespeed", "critical", "ability" }) do
		if mutId == base or mutId:sub(1, #base + 1) == base .. "-" or mutId == base .. "-percent" or mutId == base .. "-flat" then
			return base
		end
	end
	return mutId
end

local function detectMutation(cell, label, beeObj)
	local mutId, mutValue, mutKey = nil, nil, nil

	-- 1) Attributs explicites (si le jeu en expose) sur la cellule ou l'abeille.
	local sources = { cell, beeObj }
	for _, src in ipairs(sources) do
		if src then
			for k, v in pairs(readAttributes(src)) do
				local kl = tostring(k):lower()
				if kl:find("mutation", 1, true) then
					if type(v) == "number" then
						if not mutValue then mutValue = v; mutKey = k end
					elseif type(v) == "string" then
						local parsed = mutationFromWord(v)
						if parsed and not mutId then mutId = parsed; mutKey = k end
						-- Une chaîne qui ressemble à un identifiant direct ("energy", "attack-percent"...)
						local dn = norm(v)
						for _, base in ipairs({ "convertpercent", "convertflat", "convert", "attackpercent", "attackflat", "attack", "gatherpercent", "gatherflat", "gather", "energy", "instant", "movespeed", "critical", "ability" }) do
							if not mutId and dn == base then
								if base == "convertpercent" or base == "attackpercent" or base == "gatherpercent" then
									mutId = base:gsub("percent", "-percent")
								elseif base == "convertflat" or base == "attackflat" or base == "gatherflat" then
									mutId = base:gsub("flat", "-flat")
								else
									mutId = base
								end
								mutKey = k
							end
						end
					end
				end
			end
		end
	end

	-- 2) Couleur du numéro de niveau (BSSwiki Mutation).
	local colorMut = nil
	if label then
		colorMut = nearestMutation(label.TextColor3)
		local stroke = label:FindFirstChild("UIStroke")
		if not colorMut and stroke and stroke.Color then
			colorMut = nearestMutation(stroke.Color)
		end
	end
	if not mutId then mutId = colorMut end

	-- 3) Valeur numérique éventuellement stockée dans un enfant Value (best effort).
	if not mutValue and cell then
		for _, d in ipairs(cell:GetDescendants()) do
			local nm = tostring(d.Name):lower()
			if nm:find("mutation", 1, true) and d.Value ~= nil and type(d.Value) == "number" then
				mutValue = d.Value
				mutKey = d.Name
				break
			end
		end
	end

	if mutId and (mutId == "attack" or mutId == "gather" or mutId == "convert") and type(mutValue) == "number" then
		-- On ne peut pas deviner le signe + ou % sans clé explicite : on laisse la famille seule,
		-- sauf si la clé d'attribut précise « flat » ou « percent ».
		local kl = tostring(mutKey or ""):lower()
		if kl:find("flat", 1, true) or kl:find("plateau", 1, true) then
			mutId = mutId .. "-flat"
		elseif kl:find("percent", 1, true) or kl:find("pct", 1, true) then
			mutId = mutId .. "-percent"
		end
	end

	return mutId, (type(mutValue) == "number" and mutValue or nil), colorMut
end

local function readCell(cell)
	local cellX = getValue(cell, "CellX")
	local cellY = getValue(cell, "CellY")
	if type(cellX) ~= "number" or type(cellY) ~= "number" then
		local a, b = tostring(cell.Name):match("^C(%d+),(%d+)$")
		cellX = tonumber(a) or cellX
		cellY = tonumber(b) or cellY
	end
	if type(cellX) ~= "number" or type(cellY) ~= "number" then return nil end

	local locked = getValue(cell, "CellLocked")
	locked = locked == true

	local cellTypeVal = getValue(cell, "CellType")
	local beeObj = nil
	local beeChild = cell:FindFirstChild("Bee")
	if beeChild then
		beeObj = safe(function() return beeChild.Value end)
	end

	-- Un nom d'abeille valide (on ignore les valeurs génériques de cellule vide).
	local function validBeeName(raw)
		if raw == nil then return nil end
		local r = trim(raw)
		local l = r:lower()
		if r == "" or l == "none" or l == "nil" or l == "default" or l == "empty" or l == "locked" or l == "normal" then
			return nil
		end
		return r
	end

	-- CellType.Value est historiquement le type d'abeille ; on tente aussi Bee.Value.Name
	-- (ObjectValue vers le modèle de l'abeille) et l'attribut BeeType.
	local beeRaw = validBeeName(cellTypeVal)
	if not beeRaw and beeObj then
		beeRaw = validBeeName(safe(function() return beeObj.Name end))
	end
	if not beeRaw and beeObj then
		beeRaw = validBeeName(safe(function() return beeObj:GetAttribute("BeeType") end))
	end
	if not beeRaw and cell then
		beeRaw = validBeeName(getValue(cell, "BeeType"))
	end
	if not beeRaw then
		return { c = cellX, r = cellY, locked = locked, empty = true }
	end

	local levelPart = cell:FindFirstChild("LevelPart")
	local label = levelPart and findPath(levelPart, { "SurfaceGui", "TextLabel" })
	local level = nil
	if label then
		level = tonumber(trim(label.Text):match("%d+"))
	end
	if not level then
		local lv = getValue(cell, "Level")
		if type(lv) == "number" then level = lv end
	end
	if not level and beeObj then
		local lv = safe(function() return beeObj:GetAttribute("Level") end)
		if type(lv) == "number" then level = lv end
	end

	local gifted = cell:FindFirstChild("GiftedCell") ~= nil
	if not gifted then
		for _, k in ipairs({ "Gifted", "gifted", "IsGifted" }) do
			local v = safe(function() return cell:GetAttribute(k) end)
			if v == true then gifted = true end
		end
	end

	local radioactive = false
	local faceplate = cell:FindFirstChild("Faceplate")
	if faceplate and faceplate:FindFirstChild("RadioactiveAttachment") then radioactive = true end
	if cell:FindFirstChild("RadioactiveGlow") then radioactive = true end
	for _, d in ipairs(cell:GetDescendants()) do
		if tostring(d.Name):find("Radioactive", 1, true) then radioactive = true; break end
	end

	local mutId, mutValue, colorMut = detectMutation(cell, label, beeObj)
	-- mutId est soit un identifiant précis (attack-flat, energy...), soit une famille ambiguë
	-- issue de la couleur (attack, convert, gather) ; on transmet tel quel.
	local mutation = mutId

	local beequip = trim(getValue(cell, "BeequipType"))
	if beequip == "" or beequip:lower() == "none" then beequip = nil end

	return {
		c = cellX, r = cellY, locked = locked, empty = false,
		beeRaw = beeRaw,
		level = level, gifted = gifted,
		mutation = mutation, mutId = mutId, mutValue = mutValue, colorMut = colorMut,
		beequip = beequip, radioactive = radioactive,
	}
end

-- ----------------------------------------------------------------------------
-- Collecte
-- ----------------------------------------------------------------------------
local lines = {}
local function add(s) lines[#lines + 1] = s end

local generated = os.date("!%Y-%m-%dT%H:%M:%SZ")
local snapshotNotes = {}

add("=== BSS PLAYER SNAPSHOT v1 ===")
add("player=" .. token(player.Name))
add("generated=" .. generated)
add("place_id=" .. tostring(game.PlaceId))

-- Monnaie / sac (CoreStats)
local core = player:FindFirstChild("CoreStats")
local honey = core and getValue(core, "Honey") or nil
local pollen = core and getValue(core, "Pollen") or nil
local capacity = core and getValue(core, "Capacity") or nil
if type(honey) == "number" then add("currency_honey=" .. fmtNum(honey)) end
if type(pollen) == "number" then add("currency_pollen=" .. fmtNum(pollen)) end
if type(capacity) == "number" then add("currency_capacity=" .. fmtNum(capacity)) end

-- Position (utile pour situer le joueur)
local character = player.Character
local root = character and character:FindFirstChild("HumanoidRootPart")
if root and root.Position then
	local p = root.Position
	add(string.format("player_pos=%.1f,%.1f,%.1f", p.X, p.Y, p.Z))
end

-- Stuff équipé
local stuff = {}
if character then
	local ok, res = pcall(extractStuff, character)
	if ok then stuff = res or {} end
end
local stuffOrder = { "tool", "bag", "mask", "leftGuard", "rightGuard", "belt", "boots" }
local stuffParts = {}
for _, slot in ipairs(stuffOrder) do
	if stuff[slot] then stuffParts[#stuffParts + 1] = slot .. "=" .. tostring(stuff[slot]) end
end
if #stuffParts > 0 then add("STUFF " .. table.concat(stuffParts, " ")) end

-- Ruche
local hive, hiveErr = findHive()
local slotsCount, beeCount = nil, nil
if hive then
	local hiveId = getValue(hive, "HiveID")
	add("hive_model=" .. token(hive.Name))
	if hiveId ~= nil then add("hive_id=" .. tostring(hiveId)) end
	local cellsFolder = hive:FindFirstChild("Cells")
	if cellsFolder then
		local total, locked, populated = 0, 0, 0
		local cellRecords = {}
		for _, cell in ipairs(cellsFolder:GetChildren()) do
			if cell:IsA("Model") or cell:IsA("Folder") then
				local rec = safe(readCell, cell) or nil
				if rec then
					total = total + 1
					if rec.locked then locked = locked + 1 end
					if not rec.empty and not rec.locked then populated = populated + 1 end
					cellRecords[#cellRecords + 1] = rec
				end
			end
		end
		table.sort(cellRecords, function(a, b)
			if a.r ~= b.r then return a.r < b.r end
			return a.c < b.c
		end)
		slotsCount = (locked > 0) and (total - locked) or total
		if slotsCount < 1 then slotsCount = total end
		beeCount = populated
		add("hive_slots=" .. tostring(slotsCount))
		add("hive_bees=" .. tostring(populated))
		for _, rec in ipairs(cellRecords) do
			if not rec.locked and not rec.empty then
				local beeToken = norm(rec.beeRaw):gsub("bee$", "")
				if beeToken == "" then beeToken = norm(rec.beeRaw) end
				add(string.format(
					"HIVE_CELL c=%d r=%d bee=%s name=%s level=%s gifted=%d mutation=%s mutation_value=%s beequip=%s radioactive=%d",
					rec.c, rec.r, beeToken, token(rec.beeRaw),
					rec.level and fmtNum(rec.level) or "-",
					rec.gifted and 1 or 0,
					rec.mutation or "-",
					rec.mutValue and fmtNum(rec.mutValue) or "-",
					rec.beequip and token(rec.beequip) or "-",
					rec.radioactive and 1 or 0
				))
			end
		end
		if populated == 0 then snapshotNotes[#snapshotNotes + 1] = "Ruche trouvee mais aucune abeille lisible dans Cells (ecran de chargement ?)." end
	else
		snapshotNotes[#snapshotNotes + 1] = "Dossier Cells introuvable dans la ruche."
	end
else
	snapshotNotes[#snapshotNotes + 1] = hiveErr or "Ruche introuvable."
end

-- Attributs scalaires du joueur / personnage / ruche (souvent la source de stats cachées)
local function appendAttrs(label, inst, filter, maxCount)
	if not inst then return end
	local attrs = readAttributes(inst)
	local keys = {}
	for k, v in pairs(attrs) do
		local tv = type(v)
		if tv == "string" or tv == "number" or tv == "boolean" then
			if not filter or filter(tostring(k):lower()) then keys[#keys + 1] = k end
		end
	end
	table.sort(keys)
	local n = 0
	for _, k in ipairs(keys) do
		n = n + 1
		if n > (maxCount or 60) then break end
		local v = attrs[k]
		local sv = type(v) == "number" and fmtNum(v) or (type(v) == "boolean" and (v and "1" or "0") or token(v))
		add("ATTR " .. label .. "." .. token(k) .. "=" .. sv)
	end
end

local statKeyPattern = "pollen|honey|capacity|convert|crit|super|loot|luck|defen|ability|instant|boost|buff|field|nectar|bean|goo|token|stack|level|hive|bee|sticker|amulet|gifted|mutation|speed|energy"
local function isStatKey(k)
	return tostring(k):lower():find(statKeyPattern) ~= nil
end

local okAttr = pcall(function()
	appendAttrs("player", player, nil, 70)
	appendAttrs("char", character, isStatKey, 40)
	appendAttrs("root", root, isStatKey, 20)
	if hive then appendAttrs("hive", hive, isStatKey, 30) end
end)

-- Interface : Buffs, System Page, Backpack, popup d'abeille
local playerGui = player:FindFirstChild("PlayerGui")
local screenGui = playerGui and playerGui:FindFirstChild("ScreenGui") or nil

if playerGui then
	-- Buffs actifs (barre supérieure du HUD)
	local bonuses = screenGui and screenGui:FindFirstChild("Bonuses") or nil
	if bonuses then
		local children = bonuses:GetChildren()
		for _, b in ipairs(children) do
			local texts = collectTexts(b, 4)
			local suffix = (#texts > 0) and (" | " .. oneLine(table.concat(texts, " / "))) or ""
			add("BUFF " .. token(b.Name) .. suffix)
		end
	end

	-- Stats du menu Systeme (generees quand le menu a ete ouvert au moins une fois).
	-- Best effort : si le panneau est vide et que l'executeur fournit firesignal, on tente
	-- d'ouvrir l'onglet "System Tab" du menu avant de relire.
	local menus = screenGui and screenGui:FindFirstChild("Menus") or nil
	local system = screenGui and findPath(screenGui, { "Menus", "Children", "System" }) or nil
	if not system and menus then
		for _, d in ipairs(menus:GetDescendants()) do
			if d.Name == "System" and (d:IsA("Frame") or d:IsA("ScrollingFrame") or d:IsA("CanvasGroup")) then
				system = d
				break
			end
		end
	end
	local texts = system and collectTexts(system, 180) or {}

	local function tryOpenSystemTab()
		local fired = false
		local tabs = menus and menus:FindFirstChild("ChildTabs") or nil
		local tab = tabs and (tabs:FindFirstChild("System Tab") or tabs:FindFirstChild("System")) or nil
		if not tab then return false end
		local fn = (type(firesignal) == "function" and firesignal) or nil
		if not fn and type(getgenv) == "function" then
			local env = getgenv()
			if type(env) == "table" and type(env.firesignal) == "function" then fn = env.firesignal end
		end
		if not fn then return false end
		local ok = pcall(function() fn(tab.MouseButton1Click) end)
		if not ok then ok = pcall(function() fn(tab.Activated) end) end
		if ok then
			if type(task) == "table" and type(task.wait) == "function" then pcall(task.wait, 0.2)
			elseif type(wait) == "function" then pcall(wait, 0.2) end
			fired = true
		end
		return fired
	end

	if #texts == 0 then
		local triedOpen = false
		pcall(function() triedOpen = tryOpenSystemTab() end)
		if system then texts = collectTexts(system, 180) end
		if #texts == 0 and menus then
			-- Repli : cherche dans tout le menu les lignes qui ressemblent a des stats.
			local statWords = { "pollen", "capacity", "convert", "attack", "crit", "defense", "defence", "honey per", "loot luck", "instant", "ability rate", "white", "red", "blue", "field" }
			local found = {}
			for _, d in ipairs(menus:GetDescendants()) do
				local cls = d.ClassName
				if cls == "TextLabel" or cls == "TextButton" then
					local t = oneLine(d.Text)
					local tl = t:lower()
					if t ~= "" then
						for _, w in ipairs(statWords) do
							if tl:find(w, 1, true) then found[#found + 1] = t; break end
						end
					end
				end
				if #found >= 160 then break end
			end
			if #found > 0 then texts = found end
		end
		if #texts == 0 then
			if triedOpen then
				snapshotNotes[#snapshotNotes + 1] = "Menu Systeme vide meme apres ouverture de l'onglet System : ouvre le menu (engrenage) sur l'onglet System, puis relance le script."
			else
				snapshotNotes[#snapshotNotes + 1] = "Menu Systeme vide : ouvre l'onglet System (engrenage) puis relance le script pour capturer les stats detaillees."
			end
		end
	end
	if not system and #texts == 0 then
		snapshotNotes[#snapshotNotes + 1] = "Menu Systeme introuvable dans l'interface."
	end
	for _, t in ipairs(texts) do
		add("RAW_STATS " .. t)
	end

	-- Inventaire (si le Backpack a été ouvert au moins une fois)
	local backpack = screenGui and screenGui:FindFirstChild("BackpackGui") or nil
	if backpack then
		local texts = collectTexts(backpack, 160)
		for _, t in ipairs(texts) do
			add("RAW_ITEMS " .. t)
		end
	end

	-- Popup d'une abeille (mutation exacte, beequip, drives de Digital Bee) si ouverte
	local beeStats = screenGui and screenGui:FindFirstChild("BeeStats") or nil
	if beeStats then
		local texts = collectTexts(beeStats, 60)
		local interesting = {}
		for _, t in ipairs(texts) do
			if t:lower():find("mutation", 1, true) or t:lower():find("drives", 1, true) or t:match("%d") or t:find("Gifted", 1, true) then
				interesting[#interesting + 1] = t
			end
		end
		for _, t in ipairs(interesting) do
			add("RAW_BEE_POPUP " .. t)
		end
	end
end

for _, note in ipairs(snapshotNotes) do
	add("NOTE " .. note)
end

add("=== END BSS PLAYER SNAPSHOT ===")

local snapshot = table.concat(lines, "\n")

-- ----------------------------------------------------------------------------
-- Sortie : console, presse-papiers, fichier, fenêtre avec bouton Copier
-- ----------------------------------------------------------------------------
print("\n" .. snapshot .. "\n")

local copied = false
if type(setclipboard) == "function" then
	copied = pcall(setclipboard, snapshot)
end

if type(writefile) == "function" then
	pcall(writefile, "bss_player_snapshot.txt", snapshot)
end

-- Fenêtre de copie manuelle (utile si setclipboard n'existe pas dans l'exécuteur)
local guiOk, guiErr = pcall(function()
	local old = playerGui:FindFirstChild("BSSPlayerSnapshotGui")
	if old then old:Destroy() end

	local sg = Instance.new("ScreenGui")
	sg.Name = "BSSPlayerSnapshotGui"
	sg.ResetOnSpawn = false
	sg.IgnoreGuiInset = true
	sg.DisplayOrder = 100000
	sg.Parent = playerGui

	local frame = Instance.new("Frame")
	frame.Size = UDim2.new(0, 760, 0, 580)
	frame.Position = UDim2.new(0.5, -380, 0.5, -290)
	frame.BackgroundColor3 = Color3.fromRGB(17, 22, 34)
	frame.BorderSizePixel = 0
	frame.Parent = sg

	local corner = Instance.new("UICorner")
	corner.CornerRadius = UDim.new(0, 12)
	corner.Parent = frame

	local title = Instance.new("TextLabel")
	title.Size = UDim2.new(1, -24, 0, 36)
	title.Position = UDim2.new(0, 12, 0, 8)
	title.BackgroundTransparency = 1
	title.Text = "BSS Player Snapshot - pret a coller dans Bee Swarm Intelligence"
	title.TextColor3 = Color3.fromRGB(246, 183, 60)
	title.Font = Enum.Font.GothamBold
	title.TextSize = 15
	title.TextXAlignment = Enum.TextXAlignment.Left
	title.Parent = frame

	local status = Instance.new("TextLabel")
	status.Size = UDim2.new(1, -24, 0, 24)
	status.Position = UDim2.new(0, 12, 0, 44)
	status.BackgroundTransparency = 1
	status.Text = (copied and "Deja copie dans le presse-papiers. " or "") .. "Selectionne tout (Ctrl+A) puis copie (Ctrl+C), ou clique sur Copier."
	status.TextColor3 = Color3.fromRGB(160, 172, 194)
	status.Font = Enum.Font.Gotham
	status.TextSize = 12
	status.TextXAlignment = Enum.TextXAlignment.Left
	status.Parent = frame

	local box = Instance.new("TextBox")
	box.Size = UDim2.new(1, -24, 1, -126)
	box.Position = UDim2.new(0, 12, 0, 72)
	box.BackgroundColor3 = Color3.fromRGB(9, 13, 22)
	box.BorderSizePixel = 0
	box.ClearTextOnFocus = false
	box.TextEditable = false
	box.MultiLine = true
	box.TextWrapped = false
	box.TextXAlignment = Enum.TextXAlignment.Left
	box.TextYAlignment = Enum.TextYAlignment.Top
	box.TextColor3 = Color3.fromRGB(225, 233, 248)
	box.Font = Enum.Font.Code
	box.TextSize = 13
	box.Text = snapshot
	box.Parent = frame

	local copyBtn = Instance.new("TextButton")
	copyBtn.Size = UDim2.new(0, 190, 0, 36)
	copyBtn.Position = UDim2.new(0, 12, 1, -44)
	copyBtn.BackgroundColor3 = Color3.fromRGB(246, 183, 60)
	copyBtn.BorderSizePixel = 0
	copyBtn.Text = "Copier le snapshot"
	copyBtn.TextColor3 = Color3.fromRGB(25, 18, 0)
	copyBtn.Font = Enum.Font.GothamBold
	copyBtn.TextSize = 14
	copyBtn.Parent = frame
	local c2 = Instance.new("UICorner")
	c2.CornerRadius = UDim.new(0, 8)
	c2.Parent = copyBtn

	local closeBtn = Instance.new("TextButton")
	closeBtn.Size = UDim2.new(0, 90, 0, 36)
	closeBtn.Position = UDim2.new(1, -102, 1, -44)
	closeBtn.BackgroundColor3 = Color3.fromRGB(30, 40, 62)
	closeBtn.BorderSizePixel = 0
	closeBtn.Text = "Fermer"
	closeBtn.TextColor3 = Color3.fromRGB(225, 233, 248)
	closeBtn.Font = Enum.Font.GothamBold
	closeBtn.TextSize = 14
	closeBtn.Parent = frame
	local c3 = Instance.new("UICorner")
	c3.CornerRadius = UDim.new(0, 8)
	c3.Parent = closeBtn

	copyBtn.MouseButton1Click:Connect(function()
		local ok = false
		if type(setclipboard) == "function" then
			ok = pcall(setclipboard, snapshot)
		end
		if ok then
			copied = true
			status.Text = "Snapshot copie dans le presse-papiers. Colle-le dans le chat de l'IA."
			status.TextColor3 = Color3.fromRGB(126, 230, 173)
		else
			status.Text = "setclipboard indisponible : clique dans la zone de texte, Ctrl+A puis Ctrl+C."
			status.TextColor3 = Color3.fromRGB(246, 201, 94)
		end
	end)
	closeBtn.MouseButton1Click:Connect(function()
		sg:Destroy()
	end)
end)

if not guiOk then
	warn("Fenetre de copie indisponible : " .. tostring(guiErr) .. " - le snapshot reste dans la console (et le presse-papiers si setclipboard existe).")
end
